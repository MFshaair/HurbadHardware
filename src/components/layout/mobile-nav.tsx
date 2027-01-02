import dynamic from 'next/dynamic';

export const MobileNav = dynamic(() => import('./mobile-nav-impl').then((m) => m.MobileNav));
