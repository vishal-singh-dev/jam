import React, { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link, useNavigate } from '../router';

export interface LayoutProps {
  children: ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            {/* Logo */}
            <div className="flex items-center space-x-3">
              <Link to="/dashboard" className="flex items-center space-x-2">
                <div className="w-9 h-9 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-lg shadow-sm">
                  W
                </div>
                <span className="text-xl font-bold text-gray-900 tracking-tight">Whiteboard</span>
              </Link>
            </div>

            {/* User & Actions */}
            <div className="flex items-center space-x-4">
              {user ? (
                <>
                  <div className="hidden sm:flex flex-col text-right">
                    <span className="text-sm font-semibold text-gray-800">{user.display_name}</span>
                    <span className="text-xs text-gray-500">{user.email}</span>
                  </div>
                  <div className="w-9 h-9 bg-blue-100 text-blue-700 font-semibold rounded-full flex items-center justify-center text-sm uppercase">
                    {user.display_name.charAt(0)}
                  </div>
                  <button
                    onClick={handleLogout}
                    className="text-sm font-medium text-gray-600 hover:text-red-600 px-3 py-1.5 rounded-md hover:bg-gray-100 transition-colors"
                  >
                    Log out
                  </button>
                </>
              ) : (
                <div className="flex items-center space-x-3">
                  <Link
                    to="/login"
                    className="text-sm font-medium text-gray-700 hover:text-blue-600 px-3 py-1.5 rounded-md"
                  >
                    Log in
                  </Link>
                  <Link
                    to="/signup"
                    className="text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 px-3.5 py-1.5 rounded-md shadow-sm transition-colors"
                  >
                    Sign up
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
};
