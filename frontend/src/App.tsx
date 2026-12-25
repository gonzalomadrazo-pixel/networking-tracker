import { Center, Loader } from '@mantine/core';
import { auth } from './lib/authClient';
import { AuthPage } from './components/AuthPage';
import { ContactsPage } from './components/ContactsPage';
import { FirmDetail } from './components/FirmDetail';
import { FirmsPage } from './components/FirmsPage';
import { useRoute } from './lib/route';

export default function App() {
  // Subscribes to session changes, so signing in or out re-renders the app.
  const { data: session, isPending } = auth.useSession();
  const route = useRoute();

  if (isPending) {
    return (
      <Center h="100vh">
        <Loader />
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
  if (route.page === 'firms') return <FirmsPage userEmail={userEmail} />;
  return <ContactsPage userEmail={userEmail} />;
}
