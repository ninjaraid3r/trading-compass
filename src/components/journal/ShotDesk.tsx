import { useEffect, useState } from "react";
import { DeskNav } from "@/components/dashboard/DeskNav";

type Shot = { id: string; name: string; dataUrl: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("tj-shots", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("shots", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readShots(): Promise<Shot[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction("shots").objectStore("shots").getAll();
    request.onsuccess = () => resolve(request.result as Shot[]);
    request.onerror = () => reject(request.error);
  });
}

async function writeShot(shot: Shot) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction("shots", "readwrite").objectStore("shots").put(shot);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export function ShotDesk() {
  const [shots, setShots] = useState<Shot[]>([]);
  const [open, setOpen] = useState<Shot | null>(null);
  useEffect(() => {
    void readShots().then(setShots).catch(() => setShots([]));
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const onFiles = async (files: File[]) => {
    if (files.length === 0) return;
    for (const file of files) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const shot = { id: `${Date.now()}-${file.name}`, name: file.name, dataUrl };
      await writeShot(shot);
    }
    setShots(await readShots());
  };
  return (
    <main className="mx-auto min-h-screen max-w-[1100px] space-y-4 bg-background px-4 py-8 text-black">
      <header className="flex items-end justify-between border-b-2 border-black pb-3">
        <h1 className="text-2xl font-bold tracking-[0.2em]">SHOTS</h1>
        <DeskNav />
      </header>
      <input
        type="file"
        accept="image/*"
        multiple
        onChange={(event) => {
          const files = event.target.files ? [...event.target.files] : [];
          event.target.value = "";
          void onFiles(files);
        }}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {shots.map((shot) => (
          <button key={shot.id} type="button" className="overflow-hidden rounded-md border border-black/15 bg-white" onClick={() => setOpen(shot)}>
            <img src={shot.dataUrl} alt={shot.name} className="h-40 w-full object-cover" />
          </button>
        ))}
      </div>
      {open && (
        <button
          type="button"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setOpen(null)}
          aria-label="Close screenshot"
        >
          <img src={open.dataUrl} alt={open.name} className="max-h-full max-w-full object-contain" />
        </button>
      )}
    </main>
  );
}
