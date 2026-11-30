import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from '../router';
import { Alert } from '../components/Alert';
import { LoadingSpinner } from '../components/LoadingSpinner';
import * as authApi from '../api/auth';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get('token') || '';

  const [token, setToken] = useState(tokenParam);
  const [isLoading, setIsLoading] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const performVerification = async (verifyToken: string) => {
    if (!verifyToken.trim()) return;
    setIsLoading(true);
    setStatus('idle');
    setMessage(null);

    try {
      const res = await authApi.verifyEmail(verifyToken.trim());
      setStatus('success');
      setMessage(res.message || 'Email successfully verified! You may now sign in.');
    } catch (err: any) {
      setStatus('error');
      setMessage(err.message || 'Email verification failed or token has expired.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (tokenParam) {
      performVerification(tokenParam);
    }
  }, [tokenParam]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performVerification(token);
  };

  return (
    <div className="min-h-[70vh] flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md bg-white p-8 rounded-xl shadow border border-gray-100">
        <h2 className="text-2xl font-bold text-gray-900 text-center mb-6">
          Email Verification
        </h2>

        {status === 'success' && (
          <div className="space-y-5 text-center">
            <Alert type="success" message={message || 'Email verified successfully!'} />
            <Link
              to="/login"
              className="inline-block w-full py-2.5 px-4 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
            >
              Sign In to Your Account
            </Link>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-5">
            <Alert type="error" message={message || 'Verification failed.'} />
            <p className="text-sm text-gray-600 text-center">
              Please enter your verification token manually or request a new verification email.
            </p>
          </div>
        )}

        {status !== 'success' && (
          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="token" className="block text-sm font-medium text-gray-700">
                Verification Token
              </label>
              <input
                id="token"
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                placeholder="Paste your verification token here"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 transition-colors"
            >
              {isLoading ? <LoadingSpinner size="sm" label="Verifying..." /> : 'Verify Email'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
