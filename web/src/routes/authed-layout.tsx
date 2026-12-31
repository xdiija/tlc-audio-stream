import { Link, Outlet } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { signOut } from '@/session/sign-out';

export function AuthedLayout() {
  const [leaving, setLeaving] = useState(false);
  return (
    <>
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
    </>
  );
}
