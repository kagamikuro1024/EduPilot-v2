import type { ReactNode } from "react";
import s from "./ChatScreen.module.css";

export const CHAT_SUGGESTIONS = ["Điểm quá trình của tôi hiện là bao nhiêu?", "Tuần này tôi có những buổi học nào?"];

function observeDock(dock: HTMLDivElement | null) {
  if (!dock?.parentElement) return;
  const room = dock.parentElement;
  const measure = () => room.style.setProperty("--chat-dock-height", `${dock.offsetHeight}px`);
  const observer = new ResizeObserver(measure);
  measure();
  observer.observe(dock, { box: "border-box" });
  return () => observer.disconnect();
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
