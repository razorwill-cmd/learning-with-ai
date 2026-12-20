import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import * as db from '../services/db';
import { paths } from '../lib/paths';
import { SiteLogoIcon } from './icons/SiteLogoIcon';
import { ArrowLeftIcon } from './icons/ArrowLeftIcon';
import { PrinterIcon } from './icons/PrinterIcon';
import { useConfirm } from './Confirm';
import { LoadingSpinner } from './LoadingSpinner';
import { Button } from '@/src/components/ui/button';

const publicUrl = (code: string) => `${window.location.origin}${paths.certificate(code)}`;
const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

// The certificate itself, on paper: landscape, printable on one page.
export const CertificateCard: React.FC<{ cert: db.CertificateInfo }> = ({ cert }) => (
  <div className="cert paper mx-auto w-full max-w-[960px] bg-white p-3 shadow-float print:shadow-none">
    <div className="flex aspect-[1.414] flex-col items-center justify-between rounded-[18px] border-[3px] border-double border-brand-gold px-[6%] py-[5%] text-center">
      <div className="flex items-center gap-2 text-brand-text-muted"><SiteLogoIcon className="h-7 w-7 text-brand-gold" /><span className="font-medium">Learning with AI</span></div>
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.3em] text-brand-gold-text sm:text-base">Certificate of completion</p>
        <p className="mt-[4%] text-sm text-brand-text-muted sm:text-lg">This certifies that</p>
        <p className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">{cert.name}</p>
        <p className="mt-[3%] text-sm text-brand-text-muted sm:text-lg">has completed the course</p>
        <p className="mx-auto mt-2 max-w-[80%] text-xl font-medium leading-snug sm:text-3xl">{cert.course}</p>
        <p className="mt-[3%] text-sm text-brand-text-muted sm:text-base">{cert.modules} modules, every quiz passed · average quiz score {cert.score}%</p>
      </div>
      <div className="flex w-full flex-wrap items-end justify-between gap-2 text-left text-xs text-brand-text-muted sm:text-sm">
        <span>Issued {date(cert.issuedAt)}</span>
        <span className="text-right [overflow-wrap:anywhere]">Check it at {publicUrl(cert.code)}</span>
      </div>
    </div>
  </div>
);

// Your certificate for a course: earn it, share the link, print it, or remove the link.
export const CertificatePage: React.FC<{ planId: string; eligible: boolean; onBack: () => void }> = ({ planId, eligible, onBack }) => {
  const confirm = useConfirm();
  const [cert, setCert] = useState<db.CertificateInfo | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { db.getCertificate(planId).then(setCert).catch((e: any) => setError(e?.message || 'Could not load the certificate.')); }, [planId]);
  const act = async (fn: () => Promise<db.CertificateInfo | null>) => { setError(''); try { setCert(await fn()); } catch (e: any) { setError(e?.message || 'That did not work.'); } };
  const copy = async () => { try { await navigator.clipboard.writeText(publicUrl(cert!.code)); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* blocked */ } };

  return createPortal(
    <div className="book fixed inset-0 z-50 overflow-auto bg-brand-bg">
      <div className="book-toolbar sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-brand-border bg-brand-bg/95 px-4 py-3 backdrop-blur sm:px-8">
        <Button variant="outline" onClick={onBack}><ArrowLeftIcon className="h-4 w-4" />Back to the course</Button>
        {cert && <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</Button>
          <Button onClick={() => window.print()}><PrinterIcon className="h-4 w-4" />Print or save as PDF</Button>
        </div>}
      </div>
      <div className="cert-wrap px-4 py-8 sm:px-8">
        {error && <p role="alert" className="mx-auto mb-4 max-w-[960px] rounded-lg bg-brand-bad/10 p-4 text-brand-bad">{error}</p>}
        {cert === undefined ? (!error && <LoadingSpinner />) : cert ? (
          <>
            <CertificateCard cert={cert} />
            <p className="book-toolbar mx-auto mt-6 max-w-[960px] text-center text-sm text-brand-text-muted">
              Anyone with the link can see your name, the course, the date and your score.{' '}
              <button onClick={async () => { if (await confirm({ title: 'Remove this certificate?', body: 'Its public link stops working. You can earn it again here, with a new link.', action: 'Remove certificate', danger: true })) act(async () => { await db.removeCertificate(planId); return null; }); }} className="underline hover:text-brand-text">Remove it</button>
            </p>
          </>
        ) : (
          <div className="card mx-auto max-w-xl p-8 text-center">
            <p className="text-xl font-medium">{eligible ? 'You finished the course!' : 'Not finished yet'}</p>
            <p className="mt-2 text-brand-text-muted">{eligible ? 'Get a certificate with your name, the course and your quiz average, and a link anyone can open to check it.' : 'Pass every module\'s quiz to earn your certificate.'}</p>
            {eligible && <Button className="mt-6" onClick={() => act(() => db.issueCertificate(planId))}>Get my certificate</Button>}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

// What anyone sees at the public link, signed in or not.
export const PublicCertificate: React.FC<{ code: string }> = ({ code }) => {
  const [cert, setCert] = useState<db.CertificateInfo | null | undefined>(undefined);
  useEffect(() => { db.lookupCertificate(code).then(setCert).catch(() => setCert(null)); }, [code]);
  return (
    <div className="page-canvas h-dvh overflow-auto bg-brand-bg px-4 py-8 sm:px-8">
      {cert === undefined ? <LoadingSpinner /> : cert ? (
        <>
          <p className="book-toolbar mx-auto mb-4 flex max-w-[960px] items-center gap-2 text-sm text-brand-good"><span aria-hidden="true">✓</span>A real certificate, issued by Learning with AI.</p>
          <CertificateCard cert={cert} />
        </>
      ) : (
        <div className="card mx-auto max-w-xl p-8 text-center"><p className="text-xl font-medium">Certificate not found</p><p className="mt-2 text-brand-text-muted">No certificate has this code. It may have been removed by its owner.</p></div>
      )}
      <p className="book-toolbar mt-8 text-center text-sm text-brand-text-muted"><Link to={paths.home} className="underline">Learning with AI</Link></p>
    </div>
  );
};
