import { LoginForm } from '@/components/auth/LoginForm';

export default function LoginPage() {
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold mb-6">Log in</h1>
      <LoginForm />
    </main>
  );
}
