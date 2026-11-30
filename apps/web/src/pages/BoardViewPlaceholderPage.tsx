import React, { useState, useEffect } from 'react';
import { useParams, Link } from '../router';
import { Board, BoardMember, CollaborationTokenResponse } from '../api/types';
import * as boardsApi from '../api/boards';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Alert } from '../components/Alert';
import { WhiteboardCanvas } from '../canvas/WhiteboardCanvas';

export const BoardViewPlaceholderPage: React.FC = () => {
  const { boardId } = useParams<{ boardId: string }>();

  const [board, setBoard] = useState<Board | null>(null);
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [tokenInfo, setTokenInfo] = useState<CollaborationTokenResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!boardId) return;

    const loadBoardData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [boardData, membersData, tokenData] = await Promise.all([
          boardsApi.getBoard(boardId),
          boardsApi.getBoardMembers(boardId),
          boardsApi.getCollaborationToken(boardId),
        ]);
        setBoard(boardData);
        setMembers(membersData);
        setTokenInfo(tokenData);
      } catch (err: any) {
        setError(err.message || 'Failed to load board details or obtain collaboration token.');
      } finally {
        setIsLoading(false);
      }
    };

    loadBoardData();
  }, [boardId]);

  if (isLoading) {
    return (
      <div className="py-24 flex justify-center">
        <LoadingSpinner size="lg" label="Loading whiteboard..." />
      </div>
    );
  }

  if (error || !board) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <Alert type="error" message={error || 'Board not found'} className="mb-4" />
        <Link to="/dashboard" className="text-blue-600 hover:underline text-sm font-medium">
          ← Back to Dashboard
        </Link>
      </div>
    );
  }

  // Render fully interactive single-user canvas (Phase 10)
  return <WhiteboardCanvas board={board} members={members} tokenInfo={tokenInfo} />;
};
