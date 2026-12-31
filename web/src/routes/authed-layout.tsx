import { Outlet } from '@tanstack/react-router';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { signOut } from '@/session/sign-out';

export function AuthedLayout() {
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <span className="text-lg font-semibold">fakeSpotify</span>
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
      </header>
      <Outlet />
    </>
  );
}
