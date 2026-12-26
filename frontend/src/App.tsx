import { Center } from '@mantine/core';
import { auth } from './lib/authClient';
import { AuthPage } from './components/AuthPage';
import { ContactsPage } from './components/ContactsPage';
import { FirmDetail } from './components/FirmDetail';
import { FirmsPage } from './components/FirmsPage';
import { ImportPage } from './components/ImportPage';
import { useRoute } from './lib/route';
import { SkeletonBlock } from './components/ui';

export default function App() {
  // Subscribes to session changes, so signing in or out re-renders the app.
  const { data: session, isPending } = auth.useSession();
  const route = useRoute();

  if (isPending) {
    return (
      <Center h="100vh">
        <SkeletonBlock height={48} />
      </Center>
    );
  }

  if (!session?.user) {
    return <AuthPage />;
  }

  const userEmail = session.user.email ?? 'Signed in';
  if (route.page === 'firm') {
    return <FirmDetail key={route.id} id={route.id} userEmail={userEmail} />;
  }
  if (route.page === 'contacts') return <ContactsPage userEmail={userEmail} />;
  if (route.page === 'import') return <ImportPage userEmail={userEmail} />;
  return <FirmsPage userEmail={userEmail} />;
}
