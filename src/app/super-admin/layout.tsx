import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Super Admin Console | VigilAMC',
  robots: {
    index: false,
    follow: false,
  },
};

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
