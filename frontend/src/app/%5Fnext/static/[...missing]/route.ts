// Next phục vụ file có thật trước khi tới route này. MISS asset không dùng 404 HTML của AppShell.
function missing() {
  return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export { missing as GET, missing as HEAD };
