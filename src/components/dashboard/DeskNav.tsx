export function DeskNav() {
  const link =
    "text-[0.65rem] font-bold tracking-[0.18em] text-muted-foreground hover:text-foreground";
  return (
    <nav className="flex gap-4">
      <a className={link} href="/">
        DESK
      </a>
      <a className={link} href="/futures">
        FUTURES
      </a>
      <a className={link} href="/today">
        TODAY
      </a>
      <a className={link} href="/journal">
        JOURNAL
      </a>
    </nav>
  );
}
