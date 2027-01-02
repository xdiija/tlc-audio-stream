import { Link, Outlet } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PlayerBar } from '@/player/player-bar';
import { PlayerProvider, usePlayer } from '@/player/player';
import { signOut } from '@/session/sign-out';

export function AuthedLayout() {
  return (
    <PlayerProvider>
      <Shell />
    </PlayerProvider>
  );
}

function Shell() {
  const [leaving, setLeaving] = useState(false);
  const player = usePlayer();
  const barShown = player.current !== null || player.error !== null;
  return (
    <div className={barShown ? 'pb-32' : undefined}>
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <Link to="/" className="text-lg font-semibold">
          fakeSpotify
        </Link>
        <nav className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link to="/account">Conta</Link>
          </Button>
          <Button
            variant="ghost"
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              await signOut();
            }}
          >
            Sair
          </Button>
        </nav>
      </header>
      <Outlet />
      <PlayerBar />
    </div>
  );
}
