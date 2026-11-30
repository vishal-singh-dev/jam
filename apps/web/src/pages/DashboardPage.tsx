import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, Link } from '../router';
import { Board } from '../api/types';
import * as boardsApi from '../api/boards';
import { Alert } from '../components/Alert';
import { LoadingSpinner } from '../components/LoadingSpinner';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [boards, setBoards] = useState<Board[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Create board modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Deleting board state
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchBoards = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await boardsApi.getBoards(1, 100);
      setBoards(res.items || []);
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to load boards.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBoards();
  }, [fetchBoards]);

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBoardTitle.trim()) {
      setCreateError('Board title cannot be empty.');
      return;
    }

    setIsCreating(true);
    setCreateError(null);
    try {
      const created = await boardsApi.createBoard(newBoardTitle.trim());
      setIsCreateOpen(false);
      setNewBoardTitle('');
      setBoards((prev) => [created, ...prev]);
      navigate(`/boards/${created.id}`);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create board.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteBoard = async (boardId: string, title: string) => {
    if (!window.confirm(`Are you sure you want to delete "${title}"?`)) {
      return;
    }

    setDeletingId(boardId);
    try {
      await boardsApi.deleteBoard(boardId);
      setBoards((prev) => prev.filter((b) => b.id !== boardId));
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to delete board.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredBoards = boards.filter((b) =>
    b.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Welcome, {user?.display_name || 'Collaborator'}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage your collaborative whiteboards and teams.
          </p>
        </div>
        <button
          onClick={() => {
            setIsCreateOpen(true);
            setCreateError(null);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg shadow-sm hover:bg-blue-700 transition-colors"
        >
          <span>+</span>
          <span>New Board</span>
        </button>
      </div>

      {errorMessage && (
        <Alert
          type="error"
          message={errorMessage}
          onClose={() => setErrorMessage(null)}
        />
      )}

      {/* Search and Filters */}
      <div className="flex items-center justify-between">
        <div className="w-full sm:max-w-xs">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search boards..."
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div className="text-sm text-gray-500">
          {filteredBoards.length} {filteredBoards.length === 1 ? 'board' : 'boards'}
        </div>
      </div>

      {/* Board List / Grid */}
      {isLoading ? (
        <div className="py-20 flex justify-center">
          <LoadingSpinner size="lg" label="Loading boards..." />
        </div>
      ) : filteredBoards.length === 0 ? (
        <div className="bg-white border border-gray-200 border-dashed rounded-xl p-12 text-center">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-3 font-bold text-xl">
            ⎔
          </div>
          <h3 className="text-base font-semibold text-gray-900">No whiteboards found</h3>
          <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
            {searchQuery
              ? 'No boards matched your search query.'
              : 'Get started by creating your first real-time collaborative whiteboard.'}
          </p>
          {!searchQuery && (
            <div className="mt-5">
              <button
                onClick={() => setIsCreateOpen(true)}
                className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
              >
                Create Board
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredBoards.map((board) => (
            <div
              key={board.id}
              className="bg-white border border-gray-200 rounded-xl p-5 hover:shadow-md transition-shadow flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between">
                  <h3 className="text-base font-bold text-gray-900 truncate flex-1 pr-2">
                    {board.title}
                  </h3>
                  <span className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded">
                    {board.owner_id === user?.id ? 'Owner' : 'Member'}
                  </span>
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  Last updated {new Date(board.updated_at).toLocaleDateString()}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-gray-100 flex items-center justify-between">
                <Link
                  to={`/boards/${board.id}`}
                  className="text-sm font-medium text-blue-600 hover:text-blue-700"
                >
                  Open Board →
                </Link>

                {board.owner_id === user?.id && (
                  <button
                    onClick={() => handleDeleteBoard(board.id, board.title)}
                    disabled={deletingId === board.id}
                    className="text-xs font-medium text-red-500 hover:text-red-700 disabled:opacity-50"
                  >
                    {deletingId === board.id ? 'Deleting...' : 'Delete'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Board Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 border border-gray-100">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-gray-900">Create New Whiteboard</h3>
              <button
                onClick={() => setIsCreateOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                ×
              </button>
            </div>

            {createError && <Alert type="error" message={createError} className="mb-4" />}

            <form onSubmit={handleCreateBoard} className="space-y-4">
              <div>
                <label htmlFor="boardTitle" className="block text-sm font-medium text-gray-700">
                  Board Title
                </label>
                <input
                  id="boardTitle"
                  type="text"
                  required
                  autoFocus
                  value={newBoardTitle}
                  onChange={(e) => setNewBoardTitle(e.target.value)}
                  placeholder="e.g. Product Architecture Q3"
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
                >
                  {isCreating ? <LoadingSpinner size="sm" label="Creating..." /> : 'Create Board'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
