'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Loader2, Lock, Trash2, X } from 'lucide-react';

interface BillDeleteButtonProps {
    billId: string;
    /** Human readable bill description shown in the confirmation dialog. */
    billLabel: string;
}

/**
 * Trash action for the Bills list. Asks for the delete password and sends it
 * with the DELETE request; the API rejects the request when it is wrong.
 */
export default function BillDeleteButton({ billId, billLabel }: BillDeleteButtonProps) {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        const timer = setTimeout(() => inputRef.current?.focus(), 50);
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !isDeleting) setIsOpen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [isOpen, isDeleting]);

    const openDialog = () => {
        setPassword('');
        setError('');
        setIsOpen(true);
    };

    const closeDialog = () => {
        if (isDeleting) return;
        setIsOpen(false);
    };

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!password) {
            setError('Please enter the delete password.');
            return;
        }

        setIsDeleting(true);
        setError('');
        try {
            const res = await fetch(`/api/bills/${billId}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ deletePassword: password }),
            });
            const data = await res.json().catch(() => null);

            if (!res.ok || !data?.success) {
                throw new Error(data?.error || 'Failed to delete bill.');
            }

            setIsOpen(false);
            router.refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An error occurred while deleting the bill.');
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <>
            <button
                type="button"
                onClick={openDialog}
                className="text-red-600 hover:text-red-900 p-1 transition-colors"
                title="Delete Bill"
            >
                <Trash2 className="w-5 h-5" />
            </button>

            {isOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                    <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
                        <div className="flex items-start justify-between border-b border-gray-100 p-6">
                            <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900">
                                <Trash2 className="h-5 w-5 text-red-600" />
                                Delete Bill
                            </h3>
                            <button
                                type="button"
                                onClick={closeDialog}
                                disabled={isDeleting}
                                className="rounded-full p-2 text-gray-400 transition-all hover:bg-gray-100 hover:text-gray-600 disabled:opacity-50"
                                title="Close"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-4 p-6">
                            <p className="text-sm text-slate-600">
                                You are about to permanently delete{' '}
                                <span className="font-semibold text-slate-900">{billLabel}</span>. This action
                                cannot be undone.
                            </p>

                            {error && (
                                <div className="flex items-start gap-2 rounded-md border-l-4 border-red-500 bg-red-50 p-3 text-sm text-red-700">
                                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>{error}</span>
                                </div>
                            )}

                            <div>
                                <label htmlFor={`delete-password-${billId}`} className="mb-1 block text-sm font-semibold text-gray-700">
                                    Delete Password
                                </label>
                                <div className="relative">
                                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                                        <Lock className="h-4 w-4 text-gray-400" />
                                    </div>
                                    <input
                                        ref={inputRef}
                                        id={`delete-password-${billId}`}
                                        type="password"
                                        value={password}
                                        onChange={(event) => {
                                            setPassword(event.target.value);
                                            if (error) setError('');
                                        }}
                                        autoComplete="off"
                                        placeholder="Enter delete password"
                                        className="block w-full rounded-lg border border-gray-300 py-2 pl-10 pr-3 text-sm transition-all focus:border-transparent focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={closeDialog}
                                    disabled={isDeleting}
                                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isDeleting}
                                    className="inline-flex items-center justify-center rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {isDeleting ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            Deleting...
                                        </>
                                    ) : (
                                        'Delete Bill'
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
