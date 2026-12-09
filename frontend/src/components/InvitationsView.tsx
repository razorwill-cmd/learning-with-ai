
import React from 'react';
import { PageHeader } from './Page';
import { Invitation } from '../types';
import { CheckIcon } from './icons/CheckIcon';
import { XMarkIcon } from './icons/XMarkIcon';
import { Button } from '@/src/components/ui/button';

interface InvitationsViewProps {
    invitations: Invitation[];
    onRespond: (invitationId: string, status: 'accepted' | 'declined') => void;
    onBack: () => void;
}

export const InvitationsView: React.FC<InvitationsViewProps> = ({ invitations, onRespond, onBack }) => {
    return (
        <div className="page">
            <PageHeader title="Invitations" intro="Plans other people want to study with you." onBack={onBack} />
            {invitations.length === 0 ? <div className="card p-10 text-center"><p className="text-lg font-medium">No invitations waiting</p><p className="mt-1 text-brand-text-muted">When someone invites you to a plan, it appears here.</p></div>
                : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{invitations.map(v => <article key={v.id} className="card p-5"><p className="text-sm text-brand-text-muted">{v.inviterName} invited you to</p><h2 className="mt-1 text-lg font-semibold leading-snug">{v.planTitle}</h2><div className="mt-5 flex gap-2"><Button className="flex-1" onClick={() => onRespond(v.id, 'accepted')}><CheckIcon className="h-4 w-4" />Accept</Button><Button variant="outline" className="flex-1" onClick={() => onRespond(v.id, 'declined')}><XMarkIcon className="h-4 w-4" />Decline</Button></div></article>)}</div>}
        </div>
    );
};
