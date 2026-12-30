import { useEffect, useState } from "react";
import { DeskNav } from "@/components/dashboard/DeskNav";

type Note = { id: string; at: string; text: string };

export function ReflectDesk() {
  const [text, setText] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("tj-reflect");
      if (raw) setNotes(JSON.parse(raw) as Note[]);
    } catch {
      /* ignore */
    }
  }, []);
  const save = () => {
    if (!text.trim()) return;
    const next = [{ id: String(Date.now()), at: new Date().toISOString(), text: text.trim() }, ...notes];
    setNotes(next);
    localStorage.setItem("tj-reflect", JSON.stringify(next));
    setText("");
  };
  return (
    <main className="mx-auto min-h-screen max-w-[900px] space-y-4 bg-background px-4 py-8 text-black">
      <header className="flex items-end justify-between border-b-2 border-black pb-3">
        <h1 className="text-2xl font-bold tracking-[0.2em]">REFLECT</h1>
        <DeskNav />
      </header>
      <textarea
        className="min-h-36 w-full rounded-md border border-black/20 bg-white p-3 text-sm"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="What did the session do, and what will you do differently tomorrow?"
      />
      <button type="button" className="rounded-md bg-black px-3 py-1.5 text-xs font-bold tracking-[0.14em] text-white" onClick={save}>
        SAVE NOTE
      </button>
      <ul className="space-y-3">
        {notes.map((note) => (
          <li key={note.id} className="rounded-md border border-black/10 bg-white p-3">
            <p className="num text-[0.65rem] text-black/50">{note.at}</p>
            <p className="mt-1 text-sm whitespace-pre-wrap">{note.text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
