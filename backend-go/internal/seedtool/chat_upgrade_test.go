package seedtool_test

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	"github.com/edupilot/backend-go/internal/seedtool"
	"github.com/edupilot/backend-go/internal/store"
)

func TestSeedChatUpgrade(t *testing.T) {
	const question = "Phishing là gì và làm sao nhận ra một email lừa đảo?"
	const old = "Mình tìm thấy phần liên quan trong tài liệu của lớp. Bạn xem lại bài giảng tương ứng để nắm đầy đủ."
	const sha = "9108c06c8689845a471090b3d4460f4fe4cb04d03bf7d03ef1024be817b4c747"
	ctx := t.Context()
	w := newWorld(t, plan{Attendance: map[string][]string{"sv.gioi": nil}})
	var other, doc uuid.UUID
	require.NoError(t, w.pool.QueryRow(ctx, `insert into courses(subject_code,class_code,name,semester,join_code,created_by) values ('INT1007','761988','Lớp khác','2026-2027-HK1','AN7K2MR',$1) returning id`, w.teacher).Scan(&other))
	_, err := w.pool.Exec(ctx, `insert into enrollments(course_id,user_id,role_in_course,status,joined_via) values ($1,$2,'STUDENT','ACTIVE','ADMIN')`, other, w.ids["sv.gioi"])
	require.NoError(t, err)
	cp := seedtool.ChatPlan{Sessions: []seedtool.ChatSession{{Email: "sv.gioi@edupilot.local", Key: "seed-chat-session-sv.gioi-0", Turns: []seedtool.ChatTurn{{Key: "seed-chat-sv.gioi-0-0", Question: question, Answer: old}}}}}
	n, err := seedtool.SeedChat(ctx, w.pool, w.course, 10, cp, today)
	require.NoError(t, err)
	require.EqualValues(t, 2, n)
	cp.Sessions[0].Turns[0].Answer = ""
	apply := func(course uuid.UUID) (int64, error) {
		return seedtool.SeedChat(ctx, w.pool, course, 10, cp, today.Add(24*time.Hour))
	}
	var before time.Time
	require.NoError(t, w.pool.QueryRow(ctx, `select updated_at from chat_sessions where course_id=$1`, w.course).Scan(&before))
	require.NoError(t, w.pool.QueryRow(ctx, `insert into documents(course_id,title,status,sha256,blob_key,page_count,visible_to_students) values ($1,'Bài giảng','READY',$2,'slides.pdf',143,false) returning id`, w.course, sha).Scan(&doc))
	_, err = apply(w.course)
	require.Error(t, err)
	_, err = w.pool.Exec(ctx, `update documents set visible_to_students=true where id=$1`, doc)
	require.NoError(t, err)
	_, err = apply(other)
	require.Error(t, err)
	require.Equal(t, 1, count(t, w, `select count(*) from chat_messages where course_id=$1 and content=$2`, w.course, old))
	_, err = w.pool.Exec(ctx, `update chat_messages set content='Đã sửa' where course_id=$1`, w.course)
	require.NoError(t, err)
	ordinary := seedtool.ChatPlan{Sessions: []seedtool.ChatSession{{Email: cp.Sessions[0].Email, Key: "ordinary", Turns: []seedtool.ChatTurn{{Key: "ordinary-turn", Question: question, Answer: "Tự trả lời"}}}}}
	_, err = seedtool.SeedChat(ctx, w.pool, w.course, 10, ordinary, today.Add(-time.Hour))
	require.NoError(t, err)
	n, err = apply(w.course)
	require.NoError(t, err)
	require.EqualValues(t, 2, n)
	require.Equal(t, 1, count(t, w, `select count(*) from chat_messages where course_id=$1 and content='Tự trả lời'`, w.course))
	require.Equal(t, 2, count(t, w, `select count(*) from chat_messages where course_id=$1 and content=$2`, w.course, question))
	n, err = apply(w.course)
	require.NoError(t, err)
	require.Zero(t, n)
	require.Equal(t, 1, count(t, w, `select count(*) from chat_sessions where course_id=$1 and updated_at=$2`, w.course, before))
	require.Equal(t, 1, count(t, w, `select count(*) from chat_messages where course_id=$1 and role='ASSISTANT' and content like '%mật khẩu%' and jsonb_array_length(citations)=2 and citations->0->>'page_no'='24' and citations->1->>'page_no'='116' and citations->0->>'document_id'=$2 and citations->1->>'document_id'=$2`, w.course, doc.String()))
	_, err = store.New(w.pool).LibGet(ctx, store.LibGetParams{CourseID: w.course, ID: doc})
	require.NoError(t, err)
	require.Equal(t, 1, count(t, w, `select count(*) from chat_messages where course_id=$1 and role='ASSISTANT' and jsonb_array_length(citations)=2 and confidence=0.900 and not low_confidence and not no_context`, w.course))

	cp.Sessions[0].Turns = append(cp.Sessions[0].Turns,
		seedtool.ChatTurn{Key: "seed-chat-sv.gioi-0-1", Question: "Điều kiện để được dự thi cuối kỳ là gì?"},
		seedtool.ChatTurn{Key: "seed-chat-sv.gioi-0-2", Question: "Ransomware hoạt động như thế nào?"},
		seedtool.ChatTurn{Key: "seed-chat-sv.gioi-0-3", Question: "Hôm nay thời tiết ở Hà Nội thế nào?", Answer: "Mình chưa tìm thấy nội dung này trong tài liệu của lớp.", Outside: true},
	)
	n, err = apply(w.course)
	require.NoError(t, err)
	require.EqualValues(t, 6, n)
	for _, prefix := range []string{"Mình chưa tìm thấy điều kiện dự thi", "Minh hoạ kiến thức chung:", "Mình chưa tìm thấy nội dung này"} {
		require.Equal(t, 1, count(t, w, `select count(*) from chat_messages where course_id=$1 and role='ASSISTANT' and content like $2 and citations='[]' and confidence=0.150 and low_confidence and no_context`, w.course, prefix+"%"), prefix)
	}
	n, err = apply(w.course)
	require.NoError(t, err)
	require.Zero(t, n)
}
