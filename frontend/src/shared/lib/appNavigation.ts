// Màn có việc ghi nháp cần đợi có thể giữ một thao tác điều hướng của shell.
let beforeLeave: (() => Promise<boolean> | boolean) | undefined;
let request = 0;

export function guardAppNavigation(guard: () => Promise<boolean> | boolean) {
  beforeLeave = guard;
  return () => { if (beforeLeave === guard) beforeLeave = undefined; };
}

/** true: hành động nguồn không được chạy nữa, chỉ tiếp tục khi lưu xong. */
export function holdAppNavigation(navigate: () => void) {
  const guard = beforeLeave;
  const ticket = ++request;
  const result = guard?.();
  if (result === undefined || result === true) return false;
  if (result !== false) void result.then((allowed) => { if (allowed && guard === beforeLeave && ticket === request) navigate(); });
  return true;
}

export function navigateAfterSave(navigate: () => void) {
  if (!holdAppNavigation(navigate)) navigate();
}
