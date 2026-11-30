import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSearchParams, useNavigate, Link } from '../router';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Alert } from '../components/Alert';
import * as authApi from '../api/auth';

export const GoogleCallbackPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { refreshUser } = useAuth();
  const navigate = useNavigate();

  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(true);

  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state');

    if (!code || !state) {
      setError('Missing authorization code or state parameter from Google.');
      setIsProcessing(false);
      return;
    }

    const exchangeCode = async () => {
      try {
        await authApi.handleGoogleCallback(code, state);
        await refreshUser();
        navigate('/dashboard', { replace: true });
      } catch (err: any) {
        setError(err.message || 'Google authorization exchange failed.');
        setIsProcessing(false);
      }
    };

    exchangeCode();
  }, [searchParams, refreshUser, navigate]);

  return (
    <div className="min-h-[70vh] flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md bg-white p-8 rounded-xl shadow border border-gray-100 text-center">
        {isProcessing && (
          <div className="space-y-4">
            <LoadingSpinner size="lg" label="Completing Google sign in..." />
            <p className="text-gray-600 font-medium">Completing Google authentication...</p>
          </div>
        )}

        {error && (
          <div className="space-y-4">
            <Alert type="error" message={error} />
            <div>
              <Link
                to="/login"
                className="inline-flex justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700"
              >
                Return to Login
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
