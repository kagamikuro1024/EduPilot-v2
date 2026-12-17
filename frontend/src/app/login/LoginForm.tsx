"use client";

import { AuthPanel } from "@/shared/shell/AuthShell";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { acceptSession, apiClient, ApiError, authStore, refreshSession, type SessionPayload } from "@/shared/data";
import { useAuth } from "@/shared/session/AuthProvider";
import { isReturning, setReturning } from "@/shared/session/returning";
import { safeNext } from "@/shared/session/safeNext";
import { Button, Field, Input, InlineNotice, PasswordInput } from "@/shared/ui";
import s from "./login.module.css";

const REVOKED_COPY: Record<string, string> = {
  password_changed: "Bạn đã bị đăng xuất vì mật khẩu của tài khoản vừa được đổi.",
  password_reset: "Bạn đã bị đăng xuất vì mật khẩu của tài khoản vừa được đổi.",
};
const REVOKED_DEFAULT = "Bạn đã bị đăng xuất. Hãy đăng nhập lại.";

const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const auth = useAuth();
  const next = safeNext(params.get("next"));
  const revoked = params.get("revoked") ?? (auth.status === "revoked" ? (auth.reason ?? "1") : null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0); // giây còn phải chờ (LOGIN_THROTTLED)
  const passwordRef = useRef<HTMLInputElement>(null);

  // Đã có phiên (mở /login khi đang đăng nhập): vào thẳng đích an toàn.
  useEffect(() => {
    if (auth.status === "authenticated" && !busy) router.replace(next);
  }, [auth.status, busy, next, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || wait > 0) return;
    setBusy(true);
    setError(null);
    let leaving = false;
    try {
      // Lượt làm mới lúc mở trang còn bay: chờ xong rồi mới đăng nhập, vì 401 về muộn kèm lệnh xoá cookie sẽ xoá mất phiên vừa tạo.
      if (authStore.get().status === "initializing") await refreshSession();
      const { data } = await apiClient.post<SessionPayload>("/auth/login", { email: email.trim(), password });
      setReturning(true); // `/` chỉ khôi phục phiên khi có cờ này (AuthProvider)
      if (isReturning()) {
        // Tải trang thật, giữ nguyên ô mật khẩu: trình quản lý mật khẩu dựa vào đó để hỏi lưu. Trang mới lấy lại phiên bằng cookie làm mới.
        leaving = true;
        window.location.replace(next);
      } else {
        acceptSession(data); // storage bị chặn: tải lại `/` sẽ ra trang giới thiệu, nên chuyển trang trong ứng dụng
        router.replace(next);
      }
    } catch (err) {
      if (err instanceof ApiError && (err.code === "LOGIN_THROTTLED" || err.code === "RATE_LIMITED") && err.retryAfter) {
        setWait(Math.ceil(err.retryAfter)); // bị chờ / khoá / vượt giới hạn: cùng một câu, không gợi ý email có tồn tại; giữ nguyên chữ đã gõ
        setError(null);
      } else {
        setPassword("");
        setError(err instanceof ApiError ? err.userMessage : "Có lỗi xảy ra. Hãy thử lại.");
      }
      passwordRef.current?.focus();
    } finally {
      if (!leaving) setBusy(false);
    }
  }

  return (
    <AuthPanel title="Đăng nhập EduPilot">
      {revoked && (
        <InlineNotice tone="warning" compact>
          {REVOKED_COPY[revoked] ?? REVOKED_DEFAULT}
        </InlineNotice>
      )}
      <form method="post" onSubmit={submit} className={s.form} noValidate>
        <Field label="Email">
          {(id, d) => (
            <Input id={id} name="email" aria-describedby={d} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
        </Field>
        <Field label="Mật khẩu" className={s.passwordField}>
          {(id, d) => (
            <>
              <PasswordInput id={id} name="password" ref={passwordRef} aria-describedby={d} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <Link className={s.forgot} href="/forgot-password">Quên mật khẩu?</Link>
            </>
          )}
        </Field>
        {wait > 0 && (
          <p role="status" id="login-wait" className={s.problem}>
            Bạn đã thử quá nhiều lần. Thử lại sau {mmss(wait)}.
          </p>
        )}
        {error && (
          <p role="alert" className={s.problem}>
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" loading={busy} disabled={wait > 0 || !email.trim() || !password} aria-describedby={wait > 0 ? "login-wait" : undefined}>
          Đăng nhập
        </Button>
      </form>
      <p className={s.links}>
        <Link href="/register">Chưa có tài khoản? Đăng ký</Link>
      </p>
    </AuthPanel>
  );
}
