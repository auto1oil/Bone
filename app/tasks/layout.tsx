import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase-server';
import NavBar from '@/components/NavBar';
import { type Role } from '@/lib/feature-catalog';

export default async function TasksLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, email, hauler_id')
    .eq('id', user.id)
    .single();
  if (!profile) redirect('/login');
  if (profile.role === 'customer') redirect('/no-access');
  // Bone's own staff only. A hauling company's login or driver has no tasks
  // or reminders here.
  if (profile.role === 'hauler') redirect('/hauler');
  if (profile.hauler_id) redirect('/tickets');
  // Admins manage tasks from the admin Tasks page.
  if (profile.role === 'admin' || profile.role === 'master_admin') redirect('/admin/tasks');

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar role={profile.role as Role} email={profile.email} />
      <main className="max-w-5xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
