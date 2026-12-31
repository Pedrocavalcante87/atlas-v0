'use client';

import { usePathname } from 'next/navigation';
import Navbar from './Navbar';

export default function NavbarWrapper() {
  const pathname = usePathname();
  // /testar é para quem não tem acesso ao painel: a barra só levaria ao login.
  if (pathname === '/login' || pathname === '/testar') return null;
  return <Navbar />;
}
