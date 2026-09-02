import { Center, Loader } from '@mantine/core';
import { auth } from './lib/authClient';
import { AuthPage } from './components/AuthPage';
import { ContactsPage } from './components/ContactsPage';

export default function App() {
  // Subscribes to session changes, so signing in or out re-renders the app.
  const { data: session, isPending } = auth.useSession();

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

  return <ContactsPage userEmail={session.user.email ?? 'Signed in'} />;
}
