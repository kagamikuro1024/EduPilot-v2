package seedtool

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/edupilot/backend-go/internal/agent"
	"github.com/edupilot/backend-go/internal/store"
)

// ChatPlan là kế hoạch lịch sử chat riêng của seed (`scripts/seed.mjs` bước 12).
// Lý do không đi qua luồng chat thật: với `LLM_PROVIDER=fake` vectơ nhúng là băm của cả chuỗi (không có ngữ nghĩa), nên MỌI câu hỏi tự nhiên đều
// không có ngữ cảnh → độ tin cậy thấp → `ShouldEscalate` tự mở một ticket mỗi câu (126 ticket thay vì 5, BUG-S1). Lịch sử được ghi thẳng, KHÔNG tạo ticket.
type ChatPlan struct {
	Sessions []ChatSession `json:"sessions"`
}

// ChatSession là một phiên của một sinh viên của lớp; Key ổn định cho idempotency.
type ChatSession struct {
	Email string     `json:"email"`
	Key   string     `json:"key"`
	Turns []ChatTurn `json:"turns"`
}

// ChatTurn là một cặp hỏi / đáp. Outside: câu ngoài tài liệu (trợ lý trả "chưa tìm thấy", không có ngữ cảnh).
type ChatTurn struct {
	Key      string `json:"key"`
	Question string `json:"q"`
	Answer   string `json:"a"`
	Outside  bool   `json:"outside"`
}

// ParseChatPlan đọc JSON; khoá lạ bị từ chối.
func ParseChatPlan(raw []byte) (ChatPlan, error) {
	var p ChatPlan
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&p); err != nil {
		return p, fmt.Errorf("chat_plan: %w", err)
	}
	for _, s := range p.Sessions {
		for _, t := range s.Turns {
			if _, err := t.reply(); err != nil {
				return p, err
			}
		}
	}
	return p, nil
}

func (t ChatTurn) reply() (demoAnswer, error) {
	if t.Answer != "" {
		return demoAnswer{text: t.Answer}, nil
	}
	a, ok := demoReply(t.Question)
	if !ok || t.Outside {
		return demoAnswer{}, errors.New("chat_plan: thiếu câu trả lời mẫu")
	}
	return a, nil
}

// Chỉ các khóa do step12Chat tạo được thay nội dung khi chạy lại.
func (s ChatSession) demoTurn(class, key string, i int) bool {
	k, ok := strings.CutSuffix(s.Email, "@edupilot.local")
	if !ok {
		return false
	}
	switch class {
	case "761987":
		si, ok := strings.CutPrefix(s.Key, "seed-chat-session-"+k+"-")
		if !ok || len(si) != 1 || si[0] < '0' || si[0] > '3' || (si != "0" && k != "sv.gioi") {
			return false
		}
		return i < 5 && key == fmt.Sprintf("seed-chat-%s-%s-%d", k, si, i)
	case "761988":
		return i < 2 && s.Key == "seed-chat2-session-"+k && key == fmt.Sprintf("seed-chat2-%s-%d", k, i)
	}
	return false
}

func (a demoAnswer) citations(ctx context.Context, q *store.Queries, course uuid.UUID, docs map[string]store.LibGetRow) ([]agent.Citation, error) {
	out := make([]agent.Citation, 0, len(a.sources))
	for i, src := range a.sources {
		doc, ok := docs[src.sha]
		if !ok {
			id, err := q.DocFindDuplicateInCourse(ctx, store.DocFindDuplicateInCourseParams{CourseID: course, Sha256: &src.sha})
			if err != nil {
				return nil, fmt.Errorf("thiếu bản PDF mẫu trong lớp: %w", err)
			}
			doc, err = q.LibGet(ctx, store.LibGetParams{CourseID: course, ID: id})
			if err != nil {
				return nil, fmt.Errorf("sinh viên không xem được nguồn: %w", err)
			}
			docs[src.sha] = doc
		}
		if doc.BlobKey == nil || *doc.BlobKey == "" || (doc.PageCount != nil && int(*doc.PageCount) < src.page) {
			return nil, errors.New("nguồn mẫu thiếu tệp hoặc trang trích dẫn")
		}
		out = append(out, agent.Citation{N: i + 1, DocumentID: doc.ID, Title: doc.Title, PageNo: &src.page, Snippet: src.excerpt})
	}
	return out, nil
}

func detID(key string) uuid.UUID {
	return uuid.NewSHA1(uuid.NameSpaceOID, []byte("edupilot-seed-chat/"+key))
}

func hash32(s string) uint32 {
	h := fnv.New32a()
	_, _ = h.Write([]byte(s))
	return h.Sum32()
}

// SeedChat ghi phiên và tin chat của kế hoạch cho sinh viên ACTIVE của lớp; mốc thời gian rải theo băm của khoá trong `weeks` tuần tới `now`
// (tin hỏi trước tin đáp 3 giây, các cặp cách nhau 4 phút). Trả số tin thêm hoặc đổi, giữ mốc cũ khi chạy lại.
func SeedChat(ctx context.Context, pool *pgxpool.Pool, courseID uuid.UUID, weeks int, p ChatPlan, now time.Time) (int64, error) {
	if weeks < 1 || weeks > 52 {
		return 0, errors.New("--weeks phải từ 1 đến 52")
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var added int64
	q := store.New(tx)
	docs := make(map[string]store.LibGetRow)
	for _, s := range p.Sessions {
		var uid uuid.UUID
		var class string
		if err := tx.QueryRow(ctx, `select e.user_id, c.class_code from enrollments e join users u on u.id = e.user_id join courses c on c.id=e.course_id
			where e.course_id = $1 and e.role_in_course = 'STUDENT' and e.status = 'ACTIVE' and u.email = $2`, courseID, s.Email).Scan(&uid, &class); err != nil {
			return 0, fmt.Errorf("sinh viên không ACTIVE ở lớp: %w", err)
		}
		if len(s.Turns) == 0 {
			continue
		}
		start := now.Add(-time.Duration(hash32(s.Key)%uint32(weeks*7))*24*time.Hour - time.Duration(1+hash32(s.Key+"h")%20)*time.Hour) //nolint:gosec // ≤ 52·7
		sid := detID(s.Key)
		title := s.Turns[0].Question
		if utf8.RuneCountInString(title) > 100 {
			title = string([]rune(title)[:100])
		}
		demo := strings.HasPrefix(s.Key, "seed-chat")
		last := start.Add(time.Duration(len(s.Turns)-1)*4*time.Minute + 3*time.Second)
		if _, err := tx.Exec(ctx, `insert into chat_sessions (id,course_id,user_id,title,created_at,updated_at,last_message_at)
			values ($1,$2,$3,$4,$5,$6,$6) on conflict (id) do update set title=excluded.title
			where $7 and chat_sessions.course_id=$2 and chat_sessions.user_id=$3 and chat_sessions.title is distinct from excluded.title`,
			sid, courseID, uid, title, start, last, demo); err != nil {
			return 0, fmt.Errorf("ghi phiên: %w", err)
		}
		for i, t := range s.Turns {
			if demo && !s.demoTurn(class, t.Key, i) || !demo && (t.Answer == "" || strings.HasPrefix(t.Key, "seed-chat")) {
				return 0, errors.New("chat_plan: khóa lượt không thuộc phiên mẫu của lớp")
			}
			answer, err := t.reply()
			if err != nil {
				return 0, err
			}
			cites, err := answer.citations(ctx, q, courseID, docs)
			if err != nil {
				return 0, err
			}
			at := start.Add(time.Duration(i) * 4 * time.Minute)
			qid, aid := detID(t.Key+"/q"), detID(t.Key+"/a")
			noContext := t.Outside || (demo && len(cites) == 0)
			tag, err := tx.Exec(ctx, `insert into chat_messages (id,course_id,session_id,user_id,role,content,client_msg_id,reply_to,intent,citations,confidence,low_confidence,no_context,completed_at,created_at,updated_at)
				values ($1,$2,$3,$4,'USER',$5,$1,null,null,'[]',null,false,false,$6,$6,$6),
				       ($7,$2,$3,$4,'ASSISTANT',$8,null,$1,'COURSE_QA',$9,case when $10 then 0.150 else 0.900 end,$10,$10,$11,$11,$11)
				on conflict (id) do update set content=excluded.content,citations=excluded.citations,confidence=excluded.confidence,
					low_confidence=excluded.low_confidence,no_context=excluded.no_context
				where $12 and chat_messages.course_id=$2 and chat_messages.session_id=$3 and chat_messages.user_id=$4 and chat_messages.role=excluded.role
				and (chat_messages.content,chat_messages.citations,chat_messages.confidence,chat_messages.low_confidence,chat_messages.no_context)
				is distinct from (excluded.content,excluded.citations,excluded.confidence,excluded.low_confidence,excluded.no_context)`,
				qid, courseID, sid, uid, t.Question, at, aid, answer.text, cites, noContext, at.Add(3*time.Second), demo)
			if err != nil {
				return 0, fmt.Errorf("ghi lượt chat: %w", err)
			}
			added += tag.RowsAffected()
		}
	}
	return added, tx.Commit(ctx)
}
