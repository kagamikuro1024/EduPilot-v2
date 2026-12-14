import type { ReactNode } from "react";
import s from "./ChatScreen.module.css";

export const CHAT_SUGGESTIONS = ["Điểm quá trình của tôi hiện là bao nhiêu?", "Tuần này tôi có những buổi học nào?"];

function observeDock(dock: HTMLDivElement | null) {
  if (!dock?.parentElement) return;
  const room = dock.parentElement;
  const viewport = window.visualViewport;
  const measure = () => {
    const layoutHeight = document.documentElement.clientHeight;
    const visibleTop = Math.max(0, viewport?.offsetTop ?? 0);
    const visibleBottom = Math.min(layoutHeight, visibleTop + (viewport?.height ?? layoutHeight));
    const visibleHeight = Math.max(0, visibleBottom - visibleTop);
    dock.toggleAttribute("data-short", visibleHeight <= 500);
    dock.toggleAttribute("data-viewport-covered", layoutHeight > visibleBottom);
    dock.style.setProperty("--chat-visible-space", `${visibleHeight}px`);
    dock.style.setProperty("--chat-covered-bottom", `${layoutHeight - visibleBottom}px`);
    room.style.setProperty("--chat-dock-height", `${dock.offsetHeight}px`);
  };
  const observer = new ResizeObserver(measure);
  measure();
  observer.observe(dock, { box: "border-box" });
  window.addEventListener("resize", measure);
  viewport?.addEventListener("resize", measure);
  viewport?.addEventListener("scroll", measure);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", measure);
    viewport?.removeEventListener("resize", measure);
    viewport?.removeEventListener("scroll", measure);
  };
}

export function ChatDock({ children, suggestions, onPick }: { children: ReactNode; suggestions?: readonly string[]; onPick: (value: string) => void }) {
  return (
    <div ref={observeDock} className={s.composer} data-part="chat-composer">
      {children}
      {suggestions && (
        <ul className={s.suggest} data-part="chat-suggestions">
          {suggestions.map((text) => (
            <li key={text}>
              <button type="button" className={s.suggestBtn} onClick={() => onPick(text)}>{text}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
