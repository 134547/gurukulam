import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  MessageCircle,
} from 'lucide-react';
import type { PublicWebsitePost } from '../../types/websiteHub';
import { fetchPublicPostBySlugApi } from '../../services/websiteHubApiClient';

interface PublicPostDetailViewProps {
  slug: string;
  schoolName?: string;
  onBackHome: () => void;
}

export const PublicPostDetailView: React.FC<PublicPostDetailViewProps> = ({
  slug,
  schoolName = 'SVN Gurukulam',
  onBackHome,
}) => {
  const [post, setPost] = useState<PublicWebsitePost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicPostBySlugApi(slug)
      .then((res) => {
        if (!active) return;
        setPost(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Post not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const images = post?.attachments.filter((a) => a.kind === 'image') || [];
  const pdfs = post?.attachments.filter((a) => a.kind === 'pdf') || [];

  const shareText = post
    ? `*${schoolName}*\n📌 *${post.category}*\n📝 *${post.title}*\n\n${post.description.slice(0, 180)}\n\n🔗 Read Full Post: ${currentUrl}`
    : '';

  return (
    <div className="min-h-dvh sibaq-page-canvas text-[#0f1b33] px-4 py-6 sm:py-10">
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200 px-4 py-2 text-xs font-bold text-[#0b245b] hover:bg-blue-50 cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to {schoolName}
          </button>
          {post && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Link'}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white px-3 py-1.5 text-xs font-bold hover:bg-emerald-700"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Share
              </a>
            </div>
          )}
        </div>

        {loading ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-14 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading post...
          </div>
        ) : error || !post ? (
          <div className="rounded-3xl bg-white border border-slate-200 p-12 text-center space-y-3">
            <p className="text-base font-extrabold text-rose-700">{error || 'Post not found.'}</p>
            <p className="text-xs text-slate-500">This notice may have been removed or unpublished.</p>
          </div>
        ) : (
          <article className="rounded-3xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-[#0b245b] text-white px-6 py-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#e5a91f] text-[#0b245b] px-3 py-0.5 text-[11px] font-extrabold">
                  {post.category}
                </span>
                {post.className && (
                  <span className="rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-bold">
                    {post.className}
                  </span>
                )}
                {post.subject && (
                  <span className="rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-bold">
                    {post.subject}
                  </span>
                )}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-black leading-tight">
                {post.title}
              </h1>
              <div className="flex flex-wrap items-center gap-4 text-xs text-blue-100">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#e5a91f]" />
                  Published: {post.publishDate}
                </span>
                {post.eventDate && <span>Event Date: {post.eventDate}</span>}
                {post.authorName && <span>Posted by: {post.authorName}</span>}
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              {post.description && (
                <div className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {post.description}
                </div>
              )}

              {images.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Attached Images ({images.length})
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {images.map((img) => (
                      <a
                        key={img.id}
                        href={img.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-2xl overflow-hidden border border-slate-200 block hover:opacity-95"
                      >
                        <img
                          src={img.url}
                          alt={img.fileName}
                          className="w-full h-64 object-cover bg-slate-50"
                        />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {pdfs.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    PDF Documents ({pdfs.length})
                  </h2>
                  <div className="space-y-2">
                    {pdfs.map((pdf) => (
                      <a
                        key={pdf.id}
                        href={pdf.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-blue-50 px-4 py-3 transition"
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <FileText className="w-5 h-5 text-rose-600 shrink-0" />
                          <span className="text-xs sm:text-sm font-bold text-[#0b245b] truncate">
                            {pdf.fileName}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-xl bg-[#0b245b] text-white px-3 py-1.5 text-xs font-bold shrink-0">
                          <Download className="w-3.5 h-3.5" /> Open PDF
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </article>
        )}
      </div>
    </div>
  );
};
