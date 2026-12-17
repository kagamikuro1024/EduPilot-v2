import { ArrowRight, Pause, Play, ShieldCheck } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import s from "./Landing.module.css";
import { LandingMotion } from "./LandingMotion";

// Trang giới thiệu v2 theo mẫu `docs/sprints/10.7/mau/landing.html` (P-107-12, DESIGN.md §11.1): HTML tĩnh từ máy chủ, không gọi API. Số liệu khớp từng chữ với báo cáo sprint 6, 8, 9
// (docs/sprints/6/report.md dòng 34–35; 8/report.md dòng 24; 9/report.md dòng 25). Chuyển động bằng CSS + một client component (`LandingMotion`: con trỏ đoạn chạy, tab vai, khung ghim, hiện theo cuộn, hộp video).
// Lời thay cho video (WCAG 1.2.1; video chỉ có nhạc nền, không lời thoại): mỗi dòng ứng với một cảnh, theo thứ tự, khớp chữ in trong video 30 s
// `public/landing/gioi-thieu-v1.{mp4,webm}` (bản dựng đồ hoạ, không quay bằng scripts/landing-video/record.mjs).
const VIDEO_CAPTIONS = [
  "EduPilot: nền tảng vận hành lớp học có AI. Đồ án tốt nghiệp.",
  "Một học phần có 1.000 sinh viên, 20 lớp và khoảng 3.000 câu hỏi mỗi tuần, chỉ với 5 trợ giảng.",
  "Tường lửa dữ liệu cá nhân: tên và MSSV được thay bằng [SV_1], [MSSV_1] trước mọi lời gọi LLM; recall phát hiện 0,96, 0 lần chặn nhầm, 0 MSSV thật trong payload LLM.",
  "Hỏi đáp hai kênh: chat riêng và hỏi đáp công khai cho cả lớp, AI đỡ trước; câu cần người được chuyển cho giảng viên, ticket có SLA.",
  "Chấm tự luận: AI chấm nháp hai lượt kèm bằng chứng trích từ bài, gắn cờ khi kém chắc; chỉ giảng viên mới công bố điểm.",
  "Điểm cuối kỳ không do LLM tính: AI trích công thức từ quy chế, giảng viên xác nhận, mã tính bằng decimal; khớp tuyệt đối 30/30 với bảng điểm tính tay.",
  "Trắc nghiệm và lập trình C/C++ chấm tự động trong sandbox go-judge.",
  "Điểm danh và CRM sinh viên, lỗ hổng kiến thức của lớp, màn Hôm nay của giảng viên.",
  "Số đo: sự kiện SSE đầu tiên 85 ms (p95), 1.000 bài chấm trong 1,68 giờ, điểm danh 200 sinh viên p95 9,6 ms, hơn 550 ca kiểm thử tự động.",
  "Lớp học vận hành bằng AI, giảng viên luôn là người quyết định.",
] as const;

const FEATURES = [
  { name: "Hỏi đáp hai kênh", text: "Hỏi bài trong chat riêng hoặc cùng cả lớp." },
  { name: "Chấm tự luận", text: "AI chấm nháp theo tiêu chí để giảng viên duyệt." },
  { name: "Bài thi", text: "Chấm tự động bài trắc nghiệm và bài lập trình C/C++." },
  { name: "Sổ điểm theo quy chế", text: "Nhập điểm theo cột, xem cách tính và xuất sổ điểm Excel." },
  { name: "Điểm danh bằng mã QR", text: "Sinh viên quét mã; giảng viên xem lượt bất thường." },
  { name: "Luyện đề", text: "Luyện theo chủ đề hoặc thi thử có giờ và tự lưu." },
  { name: "Báo cáo lớp học", text: "Xem thống kê bài thi và báo cáo chủ đề cần ôn." },
  { name: "Tài liệu và lịch", text: "Xem tài liệu, lịch học, hạn nộp và thêm lịch qua ICS." },
] as const;

// tên lớp theo mô-đun; `is-*` là lớp trạng thái toàn cục (CSS viết bằng :global, script bật / tắt) — giữ nguyên để hình mặc định HIỆN (mẫu gắn sẵn `is-on`)
const cx = (v: string) => v.split(" ").map((n) => s[n] ?? (n.startsWith("is-") ? n : "")).filter(Boolean).join(" ");

/** Ảnh chụp màn hình từ bản demo đã seed (scripts/landing-video): `srcset` 640 / 800 / 1280 (không nhúng 1600 px cho mọi bề rộng); có width / height để không dịch bố cục. */
function Shot({ name, alt, className, single }: { name: string; alt: string; className?: string; single?: boolean }) {
  if (name === "sinh-vien-375-hom-nay-360") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/landing/${name}.webp`} width={360} height={615} alt={alt} loading="lazy" decoding="async" className={className} />;
  }
  const mid = name.startsWith("story-") ? "800w, " : "";
  if (single) {
    // một nguồn 1280 px: ảnh bị cắt vuông ở 390 px nên hiện gần 600 px rộng — bản 640 sẽ bị phóng
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/landing/${name}-1280.webp`} width={1280} height={800} alt={alt} loading="lazy" decoding="async" className={className} />;
  }
  const set = `/landing/${name}-640.webp 640w, ${mid ? `/landing/${name}-800.webp ${mid}` : ""}/landing/${name}-1280.webp 1280w`;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/landing/${name}-1280.webp`} srcSet={set} sizes="(min-width: 1024px) 1280px, 100vw" width={1280} height={800} alt={alt} loading="lazy" decoding="async" className={className} />;
}

export function Landing() {
  return (
    <div className={s.page} data-part="landing">
      <script dangerouslySetInnerHTML={{ __html: "if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('m-on')" }} />
      <LandingMotion />
      <header className={`${cx("nav")} nav`}>
  <div className={`${cx("wrap")} wrap`}>
    <a className={cx("skip")} href="#landing-main">Tới nội dung</a>
    {/* eslint-disable-next-line @next/next/no-img-element -- logo SVG tĩnh: next/image không tối ưu SVG, chỉ thêm JS */}
    <a href="#top" aria-label="EduPilot"><img src="/brand/logo-edupilot.svg" alt="" height={36} className={cx("logo")} /></a>
    <div className={cx("nav__end")}><Link className={cx("nav__link")} href="/register">Tạo tài khoản</Link><Link className={cx("btn btn--primary btn--sm")} href="/login">Đăng nhập</Link></div>
  </div>
</header>

<main id="landing-main">
  <section className={cx("sec hero")} id="top" aria-labelledby="hero-title" data-enter>
    <div className={`${cx("wrap")} wrap`}><div className={`${cx("hero-text")} hero-text`}>
      <div className={cx("hero__text")}>
        <h1 className={cx("h1")} id="hero-title"><span className={cx("ln")}>Vận hành lớp học</span> <span className={cx("ln")}>có trợ lý AI</span></h1>
        <p className={cx("lead")} data-up style={{ "--i": 0 } as CSSProperties}>Trợ lý AI trả lời câu hỏi và chấm nháp bài tự luận. Giảng viên duyệt điểm bài tập trước khi công bố.</p>
        <div className={cx("actions")} data-up style={{ "--i": 1 } as CSSProperties}><Link className={cx("btn btn--primary")} href="/login">Đăng nhập<ArrowRight className={cx("ic arr")} aria-hidden /></Link><button className={cx("btn btn--secondary")} type="button" data-open-video><Play className={cx("ic")} aria-hidden />Xem video</button></div>
      </div>
      <div className={cx("hero__shot")}><div className={cx("frame demo")} data-demo data-ui>
        <div role="img" aria-label="Ví dụ duyệt bài: giảng viên sửa điểm tiêu chí thứ hai từ 2,00 lên 2,50 rồi duyệt">
          <div aria-hidden="true">
            <p className={cx("demo__bar")}><b>Ví dụ duyệt bài</b></p>
            <div className={cx("demo__body")}>
              <p className={cx("quote")}>«…kẻ tấn công chèn chuỗi vào ô đăng nhập để câu truy vấn luôn đúng, từ đó bỏ qua bước kiểm tra mật khẩu…»</p>
              <div className={cx("rubric")}>
                <p className={cx("rubric__row rubric__row--head")}><span>Tiêu chí</span><span>AI nháp</span><span>Điểm</span></p>
                <p className={cx("rubric__row")}><span>Xác định đúng lỗ hổng</span><span className={cx("rubric__ai")}>3,00/4</span><b>3,00/4</b></p>
                <p className={cx("rubric__row rubric__row--edit")}><span>Giải thích cách khai thác</span><span className={cx("rubric__ai")}>2,00/3</span><span className={cx("stack stack--end")} data-t1><b className={cx("a-out23")}>2,00/3</b><span className={cx("a-in23 fix")}><s>2,00</s><b>2,50/3</b></span></span></p>
                <p className={cx("rubric__row")}><span>Đề xuất cách vá</span><span className={cx("rubric__ai")}>2,50/3</span><b>2,50/3</b></p>
              </div>
              <div className={cx("demo__foot")}>
                <span className={cx("stack")}><i className={cx("tag tag--draft a-out53")}>Nháp</i><i className={cx("tag tag--done a-in53")}>Đã duyệt</i></span>
                <span className={cx("total")}>Điểm bài<span className={cx("stack")}><b className={cx("a-out23")}>7,50</b><b className={cx("a-in23")}>8,00</b></span></span>
                <span className={cx("stack stack--end")}><span className={cx("chip a-out53")} data-t2>Duyệt</span><span className={cx("done a-in53")}>Đã duyệt</span></span>
              </div>
            </div>
            <span className={cx("ptr")}><i className={cx("ptr__ring")}></i><svg className={cx("ptr__i")} viewBox="0 0 24 24" width="24" height="24"><path d="M5 3l14.5 7.6-6.4 1.8-2.6 6.4z" /></svg></span>
          </div>
        </div>
        <button className={cx("pause")} data-pause type="button" aria-pressed="false" aria-label="Tạm dừng"><Pause className={cx("ic pause__p")} aria-hidden /><Play className={cx("ic pause__pl")} aria-hidden /></button>
      </div>
        <div className={cx("frame chatcard")} data-up style={{ "--i": 5 } as CSSProperties} role="img" aria-label="Ví dụ quy chế lớp mẫu: chuyên cần 9,0 × 10%, giữa kỳ 8,0 × 30%, cuối kỳ 8,3 × 60%; điểm 8,3 sau khi làm tròn một chữ số thập phân.">
          <p aria-hidden="true"><b>Ví dụ quy chế lớp mẫu</b></p>
          <p className={cx("chatcard__q")} aria-hidden="true">Điểm học phần tính thế nào ạ?</p>
          <p aria-hidden="true">Chuyên cần 9,0 × 10% · Giữa kỳ 8,0 × 30% · Cuối kỳ 8,3 × 60%. Điểm 8,3 sau khi làm tròn một chữ số thập phân.</p>
          <p className={cx("chatcard__src")} aria-hidden="true"><ShieldCheck className={cx("ic")} aria-hidden />Nguồn: Quy chế lớp mẫu</p>
        </div>
      </div>
    </div>
    <div className={cx("facts")}>
      <p className={cx("facts__title")} data-up style={{ "--i": 3 } as CSSProperties}>Quy mô thiết kế cho một học phần</p>
      <dl className={cx("facts__list")}>
        <div data-up style={{ "--i": 4 } as CSSProperties}><dt>sinh viên</dt><dd data-count="1000">1.000</dd></div>
        <div data-up style={{ "--i": 5 } as CSSProperties}><dt>lớp</dt><dd data-count="20">20</dd></div>
        <div data-up style={{ "--i": 6 } as CSSProperties}><dt>trợ giảng</dt><dd data-count="5">5</dd></div>
        <div data-up style={{ "--i": 7 } as CSSProperties}><dt>câu hỏi mỗi tuần</dt><dd><small>khoảng</small> <span data-count="3000">3.000</span></dd></div>
      </dl>
    </div></div>
  </section>

  <section className={cx("sec band featsec")} id="tinh-nang" aria-labelledby="feat-title" data-reveal>
    <div className={`${cx("wrap")} wrap`}>
      <div className={cx("head head--split")}>
        <h2 className={cx("h2")} id="feat-title" data-rv>Cả học phần trong một nơi</h2>
        <p className={cx("lead")} data-rv style={{ "--i": 1 } as CSSProperties}>Hỏi đáp, chấm bài, thi, điểm danh và sổ điểm dùng chung danh sách lớp.</p>
      </div>
      <ul className={cx("feats")}>
        {FEATURES.map(({ name, text }, i) => (
          <li key={name} className={cx("feat")} data-rv style={{ "--i": i + 2 } as CSSProperties}>
            <h3 className={cx("h3")}>{name}</h3><p>{text}</p>
          </li>
        ))}
      </ul>
    </div>
  </section>

  <section className={cx("sec flowsec")} id="bai-nop" aria-labelledby="flow-title" data-reveal>
    <div className={`${cx("wrap")} wrap`}>
      <div className={cx("head")}><h2 className={cx("h2")} id="flow-title" data-rv>Từ bài tự luận đến sổ điểm</h2></div>
      <ol className={cx("steps3")}>
        <li className={cx("step")} style={{ "--i": 0 } as CSSProperties}><span className={cx("mark")} aria-hidden="true">1</span>
          <div className={cx("card")}><h3 className={cx("h3")}>AI chấm nháp theo tiêu chí</h3>
            <div className={cx("spec")} data-ui aria-hidden="true"><b>Ví dụ duyệt bài</b><p className={cx("k")} style={{ "--k": 0 } as CSSProperties}><span>Xác định đúng lỗ hổng</span><b>3,00/4</b></p><p className={cx("k")} style={{ "--k": 1 } as CSSProperties}><span>Giải thích cách khai thác</span><b>2,00/3</b></p><p className={cx("k")} style={{ "--k": 2 } as CSSProperties}><span>Đề xuất cách vá</span><b>2,50/3</b></p><p className={cx("spec__sum")}><span>Điểm bài</span><b>7,50</b></p><i className={cx("tag tag--draft k")} style={{ "--k": 3 } as CSSProperties}>Nháp</i></div>
            <p>Bản nháp có thể kèm đoạn trích từ bài làm.</p></div></li>
        <li className={cx("step")} style={{ "--i": 1 } as CSSProperties}><span className={cx("mark")} aria-hidden="true">2</span>
          <div className={cx("card")}><h3 className={cx("h3")}>Giảng viên sửa và duyệt</h3>
            <div className={cx("spec")} data-ui role="img" aria-label="Ví dụ duyệt bài: giảng viên sửa điểm tiêu chí thứ hai từ 2,00 lên 2,50 rồi duyệt">
              <div className={cx("spec__content")} aria-hidden="true"><b>Ví dụ duyệt bài</b><p><span>Xác định đúng lỗ hổng</span><b>3,00/4</b></p><p><span>Giải thích cách khai thác</span><b><s>2,00</s><span className={cx("k")} style={{ "--k": 1, display: "inline-block" } as CSSProperties}>2,50/3</span></b></p><p><span>Đề xuất cách vá</span><b>2,50/3</b></p><p className={cx("spec__sum")}><span>Điểm bài</span><b>8,00</b></p><i className={cx("tag tag--done k")} style={{ "--k": 2 } as CSSProperties}>Đã duyệt</i></div>
            </div>
            <p>Sinh viên xem điểm và nhận xét sau khi giảng viên công bố.</p></div></li>
        <li className={cx("step")} style={{ "--i": 2 } as CSSProperties}><span className={cx("mark")} aria-hidden="true">3</span>
          <div className={cx("card")}><h3 className={cx("h3")}>Tính điểm học phần</h3>
            <div className={cx("spec")} data-ui aria-hidden="true"><b>Ví dụ quy chế lớp mẫu</b><p className={cx("k")} style={{ "--k": 0 } as CSSProperties}><span>Chuyên cần</span><b>9,0 × 10%</b></p><p className={cx("k")} style={{ "--k": 1 } as CSSProperties}><span>Giữa kỳ</span><b>8,0 × 30%</b></p><p className={cx("k")} style={{ "--k": 2 } as CSSProperties}><span>Cuối kỳ</span><b>8,3 × 60%</b></p><p className={cx("spec__sum k")} style={{ "--k": 3 } as CSSProperties}><span>Điểm học phần</span><b>8,3</b></p><small>Nguồn: Quy chế lớp mẫu · Làm tròn một chữ số thập phân</small></div>
            <p>Mở điểm học phần để xem cách tính theo quy chế lớp.</p></div></li>
      </ol>
    </div>
  </section>

  <section className={cx("sec storysec")} id="ba-man" aria-labelledby="story-title">
    <div className={`${cx("wrap story")} wrap story`}>
      <div className={cx("head")}><h2 className={cx("h2")} id="story-title">EduPilot trong ba màn</h2></div>
        <ol className={cx("story__list")}>
          <li data-story-item className={cx("story__item")}><h3 className={cx("h3")}>Chat riêng</h3><p>Có liên kết nguồn khi câu trả lời dùng tài liệu của lớp.</p></li>
          <li data-story-item className={cx("story__item")} aria-current="true"><h3 className={cx("h3")}>Duyệt bài AI chấm nháp</h3><p>Xem bài làm và điểm theo từng tiêu chí.</p></li>
          <li data-story-item className={cx("story__item")}><h3 className={cx("h3")}>Sổ điểm có giải trình</h3><p>Mở điểm học phần để xem cách tính.</p></li>
        </ol>
        <div className={cx("story__shot frame")} data-story-shots>
          <Shot name="story-chat-v1" alt="Chat riêng: trợ lý chỉ cách nhận biết email lừa đảo và dẫn nguồn ở trang 24 và 116 của tài liệu Network Security Threats" />
          <Shot name="story-review-v1" alt="Màn duyệt bài của giảng viên: bài làm bên trái, điểm từng tiêu chí, đoạn trích và nhận xét nháp bên phải" className={cx("is-on")} />
          <Shot name="story-gradebook-v1" alt="Sổ điểm: điểm học phần mở ra cách tính từng dòng" />
        </div>
    </div>
  </section>

  <section className={cx("sec dark privsec")} id="rieng-tu" aria-labelledby="priv-title" data-reveal>
    <div className={`${cx("wrap")} wrap`}>
      <div className={cx("priv")}>
        <div className={cx("priv__text")}>
          <h2 className={cx("h2")} id="priv-title" data-rv>Che thông tin nhận diện</h2>
          <p className={cx("lead")} data-rv style={{ "--i": 1 } as CSSProperties}>Trước khi gửi cho AI, EduPilot che họ tên và mã số sinh viên mà hệ thống nhận ra.</p>
          <ul className={cx("checks")}>
            <li data-rv style={{ "--i": 2 } as CSSProperties}><ShieldCheck className={cx("ic")} aria-hidden /><span>Bài đăng công khai được kiểm tra thông tin cá nhân trước khi lưu.</span></li>
            <li data-rv style={{ "--i": 3 } as CSSProperties}><ShieldCheck className={cx("ic")} aria-hidden /><span>Giảng viên và trợ giảng chỉ xem phần chat riêng được chuyển cho họ.</span></li>
          </ul>
        </div>
        <div className={cx("priv__shot frame mask")} data-drift role="img" aria-label="Ví dụ mô phỏng: đã che họ tên và mã số trong câu hỏi của Sinh Viên Mẫu.">
          <div aria-hidden="true">
            <p className={cx("mask__label")}>Sinh viên gửi</p>
            <p className={cx("mask__msg")}>Em là <mark className={cx("pii")} style={{ "--k": 0 } as CSSProperties}>Sinh Viên Mẫu</mark>, MSSV <mark className={cx("pii")} style={{ "--k": 1 } as CSSProperties}>00000001</mark>. Điểm giữa kỳ của em đã có chưa ạ?</p>
            <p className={cx("mask__arrow")}><span></span></p>
            <p className={cx("mask__label")}>Bản gửi cho AI</p>
            <p className={cx("mask__msg mask__msg--out")}>Em là <b className={cx("tok")} style={{ "--k": 0 } as CSSProperties}>[SV_1]</b>, MSSV <b className={cx("tok")} style={{ "--k": 1 } as CSSProperties}>[MSSV_1]</b>. Điểm giữa kỳ của em đã có chưa ạ?</p>
            <p className={cx("mask__foot")}><ShieldCheck className={cx("ic")} aria-hidden />Đã che họ tên và mã số trong ví dụ.</p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section className={cx("sec sodosec")} id="so-do" aria-labelledby="proof-title" data-reveal>
    <div className={`${cx("wrap")} wrap`}>
      <div className={cx("head")}><h2 className={cx("h2")} id="proof-title" data-rv>Kết quả trên dữ liệu mô phỏng</h2></div>
      <div className={cx("stats")}>
      <ol className={cx("stats__list")}>
        <li className={cx("stat")} style={{ "--i": 0 } as CSSProperties}><div><strong data-count="146">146</strong> yêu cầu thử: 0 lần lọt họ tên hoặc mã số trong danh sách lớp.</div></li>
        <li className={cx("stat")} style={{ "--i": 1 } as CSSProperties}><div>Phát hiện <strong>96/100</strong> mẫu có thông tin cần che, trong bộ 200 mẫu mô phỏng.</div></li>
        <li className={cx("stat")} style={{ "--i": 2 } as CSSProperties}><div><strong>30/30</strong> điểm học phần trong bộ kiểm thử khớp bảng tính tay.</div></li>
        <li className={cx("stat")} style={{ "--i": 3 } as CSSProperties}><div>Trong bài thử với AI mô phỏng, chấm theo lô làm thời gian tới chữ đầu tiên tăng <strong>0,05%.</strong></div></li>
      </ol>
      <div className={cx("stats__shot frame")} data-drift><Shot single name="story-gradebook-v1" alt="Sổ điểm của lớp mẫu: điểm thành phần và điểm học phần của từng sinh viên, mỗi điểm có giải trình" /></div>
      </div>
    </div>
  </section>

  <section className={cx("sec vaisec")} id="vai" aria-labelledby="roles-title" data-reveal>
    <div className={`${cx("wrap")} wrap`}>
      <div className={cx("head")}><h2 className={cx("h2")} id="roles-title" data-rv>Việc của giảng viên và sinh viên</h2>
        <div className={cx("seg")} role="tablist" aria-label="Vai"><button type="button" role="tab" id="t-gv" aria-controls="p-gv" aria-selected="true">Giảng viên</button><button type="button" role="tab" id="t-sv" aria-controls="p-sv" aria-selected="false">Sinh viên</button><span data-ind className={cx("seg__ind")} aria-hidden="true"></span></div></div>
      <div className={cx("grid")}>
        <div className={cx("vai__text")}>
          <div role="tabpanel" id="p-gv" aria-labelledby="t-gv"><h3 className={cx("h3 role__name")}>Giảng viên</h3>
            <dl className={cx("items")}>
              <div><dt>Hôm nay</dt><dd>Yêu cầu vào lớp, câu hỏi cần trả lời và bài chờ duyệt.</dd></div>
              <div><dt>Chấm bài</dt><dd>Sửa điểm theo tiêu chí, duyệt rồi công bố.</dd></div>
              <div><dt>Sổ điểm</dt><dd>Xác nhận quy chế và xem cách tính điểm học phần.</dd></div>
              <div><dt>Theo dõi lớp</dt><dd>Xem điểm danh, phát biểu và thời gian học ước tính khi bật đo.</dd></div>
            </dl></div>
          <div role="tabpanel" id="p-sv" aria-labelledby="t-sv"><h3 className={cx("h3 role__name")}>Sinh viên</h3>
            <dl className={cx("items")}>
              <div><dt>Chat riêng</dt><dd>Hỏi về điểm, chuyên cần, lịch hoặc nội dung bài học.</dd></div>
              <div><dt>Nộp bài tập</dt><dd>Nộp tệp ngay trên trang. Điểm và nhận xét chỉ hiện sau khi giảng viên công bố.</dd></div>
              <div><dt>Kết quả của tôi</dt><dd>Xem cách tính điểm học phần hoặc yêu cầu xem lại điểm bài khi còn hạn.</dd></div>
              <div><dt>Hỏi đáp công khai</dt><dd>Hỏi cả lớp và xem câu nào đã được giảng viên xác nhận.</dd></div>
            </dl></div>
        </div>
        <div className={cx("vai__shot frame")} data-role-shots data-drift>
          <Shot name="giang-vien-hom-nay" alt="Màn Hôm nay của giảng viên: việc cần xử lý xếp theo mức khẩn" className={cx("is-on")} />
          <Shot name="sinh-vien-375-hom-nay-360" alt="Màn Hôm nay của sinh viên trên điện thoại" className={cx("phone")} />
        </div>
      </div>
    
      <div className={cx("actions vai__cta")}><Link className={cx("btn btn--secondary")} href="/register">Tạo tài khoản</Link></div>
    </div>
  </section>

  <section className={cx("sec band techsec")} id="ky-thuat" aria-labelledby="tech-title" data-reveal>
    <div className={`${cx("wrap")} wrap`}>
      <div className={cx("tech")}>
        <div className={cx("tech__text")}>
          <h2 className={cx("h2")} id="tech-title" data-rv>Thiết kế cho cả học phần</h2>
          <dl className={cx("items tech__stack")}>
            <div data-rv style={{ "--i": 1 } as CSSProperties}><dt>Chấm bài theo lô</dt><dd>Bài chấm chạy nền; yêu cầu chat được ưu tiên.</dd></div>
            <div data-rv style={{ "--i": 2 } as CSSProperties}><dt>Tìm trong tài liệu</dt><dd>Có liên kết nguồn khi câu trả lời dùng tài liệu của lớp.</dd></div>
            <div data-rv style={{ "--i": 3 } as CSSProperties}><dt>Điện thoại</dt><dd>Hỏi bài, nộp tệp và điểm danh trên web.</dd></div>
            <div data-rv style={{ "--i": 4 } as CSSProperties}><dt>Bài lập trình</dt><dd>Hệ thống chấm C/C++ trong môi trường riêng.</dd></div>
          </dl>
        </div>
        <div className={cx("metrics")} data-rv>
          <h3 className={cx("h3")}>Kết quả thử tải</h3>
          <p>Đo trên máy thử với sinh viên mô phỏng.</p>
          <ol className={cx("metrics__list")}>
            <li><p className={cx("metric__num")}><span data-count="85">85</span> ms</p><p>chat bắt đầu phản hồi (95% lượt)</p></li>
            <li><p className={cx("metric__num")}>9,6 ms</p><p>xử lý một lượt điểm danh (95% lượt)</p></li>
            <li><p className={cx("metric__num")}>1,68 giờ</p><p>chấm 1.000 bài tự luận bằng AI</p></li>
          </ol>
        </div>
      </div>
    </div>
  </section>
</main>

<footer className={`${cx("sec closing")} closing`} aria-labelledby="cta-title" data-reveal>
  <div className={`${cx("wrap")} wrap`}>
    <div className={cx("close")}>
      <div className={cx("close__text")} data-rv>
        <h2 className={cx("h2")} id="cta-title">Lớp của bạn trên EduPilot</h2>
        <div className={cx("actions")}><Link className={cx("btn btn--primary")} href="/login">Đăng nhập<ArrowRight className={cx("ic arr")} aria-hidden /></Link><Link className={cx("btn btn--secondary")} href="/register">Tạo tài khoản</Link></div>
      </div>
      <div className={cx("close__shot frame")} data-drift><Shot name="giang-vien-so-diem" alt="Sổ điểm của lớp: điểm thành phần và điểm học phần của từng sinh viên" /></div>
    </div>
    <div className={cx("legal")}><p>Đồ án tốt nghiệp · Lê Văn Quang Trung · Ảnh và ví dụ dùng dữ liệu mô phỏng.</p><a href="https://github.com/kagamikuro1024/EduPilot-v2" rel="noopener noreferrer">Mã nguồn trên GitHub</a></div>
  </div>
</footer>

<dialog className={cx("dlg")} data-video-dialog aria-label="Video giới thiệu EduPilot">
        <video controls preload="none" playsInline data-poster="/landing/gioi-thieu-v1.webp" width={1280} height={720} aria-describedby="video-loi">
          <source src="/landing/gioi-thieu-v1.mp4" type="video/mp4" />
          <source src="/landing/gioi-thieu-v1.webm" type="video/webm" />
        </video>
        <p id="video-loi" className="ep-sr-only">{VIDEO_CAPTIONS.join(" ")}</p>
        <form method="dialog">
          <a className={cx("dlg__link")} href="/landing/gioi-thieu-v1.mp4" target="_blank" rel="noopener noreferrer">Mở video trong tab mới</a>
          <button className={cx("btn btn--secondary btn--sm")}>Đóng</button>
        </form>
      </dialog>
    </div>
  );
}
