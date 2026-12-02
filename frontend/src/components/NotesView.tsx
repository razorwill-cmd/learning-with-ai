
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { PageHeader } from './Page';
import { LearningPlan, Note } from '../types';
import { HighlightsPanel } from './HighlightsPanel';
import { TrashIcon } from './icons/TrashIcon';
import { PlusIcon } from './icons/PlusIcon';

interface NotesViewProps {
    notes: Note[];
    onAddNote: (title: string, content: string) => Promise<boolean>;
    onUpdateNote: (noteId: string, updates: Partial<Note>) => void;
    onDeleteNote: (noteId: string) => void;
    onBack: () => void;
    plans: LearningPlan[];
}

const TABS = [['notes', 'Notes'], ['highlights', 'Highlights']] as const;
type Tab = typeof TABS[number][0];

const NewNoteCard: React.FC<{ onAddNote: (title: string, content: string) => Promise<boolean> }> = ({ onAddNote }) => {
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const contentRef = useRef<HTMLTextAreaElement>(null);

    const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setContent(e.target.value);
        if (contentRef.current) {
            contentRef.current.style.height = 'auto';
            contentRef.current.style.height = `${contentRef.current.scrollHeight}px`;
        }
    };
    
    const [busy, setBusy] = useState(false);
    const handleSubmit = async () => {
        if (!busy && (title.trim() || content.trim())) {
            setBusy(true);
            const ok = await onAddNote(title.trim() || 'Untitled Note', content.trim());
            setBusy(false);
            if (!ok) return;
            setTitle('');
            setContent('');
            if (contentRef.current) {
                contentRef.current.style.height = 'auto';
            }
        }
    };

    return (
        <div className="card flex min-h-[200px] flex-col p-5">
            <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="New note"
                className="w-full bg-transparent text-lg font-medium text-brand-text placeholder-brand-text-muted focus:outline-none mb-2"
            />
            <textarea
                ref={contentRef}
                value={content}
                onChange={handleContentChange}
                placeholder="Start writing..."
                className="w-full bg-transparent text-brand-text-muted placeholder-brand-text-muted/70 focus:outline-none resize-none flex-grow text-sm"
                rows={3}
            />
            <button
                onClick={handleSubmit}
                disabled={!title.trim() && !content.trim()}
                className="btn-primary mt-4 self-end px-4 py-2"
            >
                <PlusIcon className="w-4 h-4" />
                Add note
            </button>
        </div>
    );
};


const NoteCard: React.FC<{ 
    note: Note; 
    onUpdateNote: (noteId: string, updates: Partial<Note>) => void;
    onDeleteNote: (noteId: string) => void;
    picked?: boolean; // opened from search: outlined for a moment
}> = ({ note, onUpdateNote, onDeleteNote, picked }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editedTitle, setEditedTitle] = useState(note.title);
    const [editedContent, setEditedContent] = useState(note.content);
    const contentRef = useRef<HTMLTextAreaElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);

    const handleSave = () => {
        if (editedTitle.trim() !== note.title || editedContent.trim() !== note.content) {
            onUpdateNote(note.id, { title: editedTitle.trim() || 'Untitled Note', content: editedContent.trim() });
        }
        setIsEditing(false);
    };

    const handleCancel = () => {
        setEditedTitle(note.title);
        setEditedContent(note.content);
        setIsEditing(false);
    };

    useEffect(() => {
        if (isEditing && contentRef.current) {
            contentRef.current.style.height = 'auto';
            contentRef.current.style.height = `${contentRef.current.scrollHeight}px`;
        }
    }, [isEditing, editedContent]);
    
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (isEditing && cardRef.current && !cardRef.current.contains(event.target as Node)) {
                handleSave();
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }); // every render, so it always saves the latest text

    return (
        <div ref={cardRef} id={`note-${note.id}`} tabIndex={-1} className={`card flex h-full min-h-[200px] flex-col p-5 transition-shadow ${picked ? 'ring-2 ring-brand-gold-text' : ''}`}>
            {isEditing ? (
                <>
                    <input
                        type="text"
                        value={editedTitle}
                        onChange={(e) => setEditedTitle(e.target.value)}
                        className="w-full bg-transparent text-lg font-medium text-brand-text focus:outline-none border-b-2 border-brand-gold mb-2"
                        autoFocus
                    />
                    <textarea
                        ref={contentRef}
                        value={editedContent}
                        onChange={(e) => setEditedContent(e.target.value)}
                        className="w-full bg-transparent text-brand-text-muted focus:outline-none resize-none flex-grow text-sm"
                        rows={5}
                    />
                </>
            ) : (
                <div role="button" tabIndex={0} aria-label={`Edit note ${note.title}`} className="flex-grow cursor-pointer rounded-xl" onClick={() => setIsEditing(true)} onKeyDown={e => { if (e.key === 'Enter') setIsEditing(true); }}>
                    <h3 className="text-lg font-semibold text-brand-text mb-2 break-words">{note.title}</h3>
                    <p className="text-brand-text-muted whitespace-pre-wrap break-words text-sm">{note.content}</p>
                </div>
            )}
            <div className="mt-3 pt-2 border-t border-brand-border flex justify-between items-center">
                {isEditing ? (
                    <div className="flex gap-2">
                        <button onClick={handleSave} className="btn-primary px-4 py-1.5">Save</button>
                        <button onClick={handleCancel} className="btn-quiet px-4 py-1.5">Cancel</button>
                    </div>
                ) : (
                    <span className="text-xs text-brand-text-muted/70">
                        {new Date(note.createdAt).toLocaleDateString()}
                    </span>
                )}
                <button
                    onClick={() => onDeleteNote(note.id)}
                    className="p-1.5 text-brand-text-muted hover:text-brand-bad hover:bg-brand-bad/10 rounded-full transition-colors"
                    aria-label="Delete note"
                >
                    <TrashIcon className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
};


export const NotesView: React.FC<NotesViewProps> = ({ notes, onAddNote, onUpdateNote, onDeleteNote, onBack, plans }) => {
    // Opened from search (/notes?note=<id>): scroll to that note and outline it for a moment.
    const location = useLocation();
    const want = new URLSearchParams(location.search).get('note');
    const [picked, setPicked] = useState<string | null>(null);
    const ready = notes.some(n => n.id === want);
    useEffect(() => {
        if (!want || !ready) return;
        const card = document.getElementById(`note-${want}`);
        card?.scrollIntoView({ block: 'center' });
        card?.focus({ preventScroll: true }); // keyboard and screen-reader users land on the note too
        setPicked(want);
        const t = setTimeout(() => setPicked(null), 2500);
        return () => clearTimeout(t);
    }, [want, ready, location.key]); // location.key: picking the same note again goes to it again

    // Notes | Highlights: a tab list with arrow keys and one tab stop. Opening a note from search shows Notes.
    const [tab, setTab] = useState<Tab>('notes');
    useEffect(() => { if (want) setTab('notes'); }, [want, location.key]);
    const tabKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const next = TABS[(TABS.findIndex(t => t[0] === tab) + step + TABS.length) % TABS.length][0];
        setTab(next);
        e.currentTarget.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
    };

    const sortedNotes = useMemo(() => {
        return [...notes].sort((a, b) => b.createdAt - a.createdAt);
    }, [notes]);
    
    return (
        <div className="page">
            <div className="">
                <PageHeader title="Notes" intro="Ideas, takeaways and the passages you marked in lessons, kept private to you." onBack={onBack} />
                <div role="tablist" aria-label="Notes and highlights" onKeyDown={tabKeys} className="mb-5 inline-flex rounded-lg bg-brand-text/[.06] p-1">
                    {TABS.map(([k, label]) => (
                        <button key={k} type="button" role="tab" id={`notes-tab-${k}`} data-tab={k} aria-selected={tab === k} aria-controls={`notes-panel-${k}`} tabIndex={tab === k ? 0 : -1} onClick={() => setTab(k)}
                            className={`rounded-md px-4 py-1.5 text-sm transition ${tab === k ? 'bg-brand-surface font-semibold text-brand-text shadow-card' : 'text-brand-text-muted hover:text-brand-text'}`}>{label}</button>
                    ))}
                </div>
                <div role="tabpanel" id={`notes-panel-${tab}`} aria-labelledby={`notes-tab-${tab}`}>
                    {tab === 'notes' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                            <NewNoteCard onAddNote={onAddNote} />
                            {sortedNotes.map(note => (
                                <NoteCard key={note.id} note={note} onUpdateNote={onUpdateNote} onDeleteNote={onDeleteNote} picked={note.id === picked} />
                            ))}
                        </div>
                    ) : <HighlightsPanel plans={plans} />}
                </div>
            </div>
        </div>
    );
};
