import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Login } from './Login';
import { useAuth } from '../context/AuthContext';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../services/posthog', () => ({ posthog: null }));

function signInFrom(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/ask" element={<p>Ask page</p>} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'reader@example.com' } });
  fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'secret-password' } });
  fireEvent.submit(screen.getByLabelText(/password/i).closest('form')!);
}

describe('Login', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({ signIn: vi.fn(() => Promise.resolve()) } as never);
  });

  it('returns to the page that sent the reader to sign in', async () => {
    signInFrom('/login?next=/ask');
    expect(await screen.findByText('Ask page')).toBeInTheDocument();
  });

  it('goes home by default, and never to another site', async () => {
    signInFrom('/login?next=//evil.example.com');
    expect(await screen.findByText('Home page')).toBeInTheDocument();
  });
});
