import { RegisterForm } from '@/components/auth/RegisterForm';

export default function RegisterPage() {
  return (
    <main className="p-8">
      <h1 className="text-2xl font-semibold mb-6">Create your shooter account</h1>
      <RegisterForm />
    </main>
  );
}
