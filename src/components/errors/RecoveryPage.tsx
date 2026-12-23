"use client";
import { Text as LocalizedText } from '@/lib/i18n'

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Headset, RotateCw } from "lucide-react";
import styles from "./RecoveryPage.module.css";
import {
  canRetryAutomatically,
  errorKind,
  type RecoveryKind,
} from "./recovery-policy";

export type RecoveryBoundaryProps = {
  error: unknown;
  reset: () => void;
  retry?: () => void;
};

const copy = {
  network: {
    heading: "Oops! Lost connection.",
    description:
      "Something interrupted your shopping experience. Check your connection and give it another try.",
  },
  server: {
    heading: "Our server is taking a moment.",
    description:
      "We couldn’t load this page right now. Please try again in a little while.",
  },
  application: {
    heading: "Something went wrong.",
    description:
      "This page ran into an unexpected problem. Try again or head back to the home page.",
  },
} satisfies Record<RecoveryKind, { heading: string; description: string }>;

function ConnectionIllustration({
  kind,
  restored,
}: {
  kind: RecoveryKind;
  restored: boolean;
}) {
  return (
    <svg
      className={styles.illustration}
      viewBox="0 0 240 152"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="120" cy="128" rx="72" ry="13" className={styles.ripple} />
      <ellipse cx="120" cy="128" rx="48" ry="8" className={styles.ripple} />
      <ellipse cx="120" cy="128" rx="24" ry="4" className={styles.ripple} />
      <circle cx="120" cy="65" r="51" className={styles.orb} />
      <g
        className={restored ? styles.restoredSignal : styles.signal}
        strokeWidth="5"
        strokeLinecap="round"
      >
        {kind === "network" ? (
          <>
            <path className={styles.wave} d="M89 59a46 46 0 0 1 62 0" />
            <path className={styles.wave} d="M98 70a32 32 0 0 1 44 0" />
            <path className={styles.wave} d="M108 81a18 18 0 0 1 24 0" />
            <circle cx="120" cy="91" r="3" fill="currentColor" stroke="none" />
            {!restored && (
              <path d="m91 94 57-60" className={styles.slash} strokeWidth="4" />
            )}
          </>
        ) : (
          <>
            <path d="M101 46h38a7 7 0 0 1 7 7v26a7 7 0 0 1-7 7h-38a7 7 0 0 1-7-7V53a7 7 0 0 1 7-7Z" />
            <path d="M94 65h52m-42-9h2m-2 19h2" />
          </>
        )}
      </g>
      <circle cx="54" cy="73" r="3" className={styles.sprinkle} />
      <circle cx="182" cy="37" r="3" className={styles.sprinkle} />
    </svg>
  );
}

export function RecoveryPage({ error, reset, retry }: RecoveryBoundaryProps) {
  const kind = errorKind(error);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [restored, setRestored] = useState(false);
  const locked = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wentOffline = useRef(false);

  const attempt = useCallback(() => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    startTransition(() => {
      // Next's retry refreshes the segment before resetting the boundary.
      if (retry) retry();
      else reset();
    });
    timer.current = setTimeout(() => {
      locked.current = false;
      setBusy(false);
      setRestored(false);
    }, 1200);
  }, [retry, reset, startTransition]);

  useEffect(() => {
    if (kind !== "network") return;
    wentOffline.current = !navigator.onLine;
    const offline = () => {
      wentOffline.current = true;
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
        setRestored(false);
        setBusy(false);
      }
    };
    const online = () => {
      if (!wentOffline.current) return;
      wentOffline.current = false;
      // Transaction pages require an explicit customer action.
      if (!canRetryAutomatically(window.location.pathname) || locked.current)
        return;
      setRestored(true);
      setBusy(true);
      reconnectTimer.current = setTimeout(() => {
        reconnectTimer.current = null;
        attempt();
      }, 350);
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    };
  }, [kind, attempt]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <div className={styles.brand} aria-label="RojFresh">
          <svg aria-hidden="true" viewBox="0 0 64 52">
            <g
              transform="translate(0 3.904761904761905) scale(0.09523809523809523)"
              fillRule="evenodd"
            >
              <path
                fill="#08377F"
                d="M1 2L246 2L269 6L287 12L316 28L336 45L336 47L347 58L359 76L363 86L366 89L375 113L381 146L381 173L377 199L364 235L362 236L355 251L345 263L345 265L341 268L341 270L323 288L321 288L309 299L289 310L288 312L266 321L266 323L326 384L326 386L345 404L345 406L373 433L373 435L397 458L400 463L247 463L244 458L236 451L236 449L229 443L229 441L215 427L215 425L200 410L200 408L185 393L185 391L178 385L172 376L165 370L159 361L152 355L152 353L150 353L148 357L112 461L1 461L10 434L31 394L45 374L48 372L48 370L53 366L53 364L76 341L78 341L82 336L104 321L127 310L155 302L194 298L221 293L238 287L260 275L281 257L281 255L288 249L298 234L309 209L314 180L311 153L302 133L286 116L266 105L246 100L87 100L87 230L64 262L38 309L38 312L32 322L18 357L1 413L1 2Z"
              />
              <path
                fill="#009FF3"
                d="M453 0L672 0L672 3L661 29L657 43L649 59L643 68L639 71L639 73L629 83L613 94L597 100L583 102L462 103L452 106L437 114L425 125L425 127L417 136L411 149L407 166L613 165L614 167L584 233L576 242L576 244L566 254L557 260L536 267L439 267L402 389L394 421L391 429L389 429L374 413L374 411L350 387L350 385L338 374L338 372L326 361L326 359L312 346L312 344L296 328L296 326L325 308L336 297L338 297L359 274L379 241L392 204L397 172L397 151L392 119L378 84L376 83L367 66L357 55L356 50L371 32L373 32L379 25L391 17L419 5L453 0ZM1 1L236 2L1 1ZM0 3L1 406L0 3ZM87 100L88 230L86 231L87 100ZM264 157L270 158L257 163L206 190L182 206L171 216L165 219L160 225L158 225L152 232L150 232L105 279L105 281L92 295L92 297L77 315L75 320L66 330L57 345L54 346L66 313L89 267L115 230L137 208L139 208L142 204L164 189L193 175L219 166L264 157ZM336 274L337 275L327 284L336 274ZM266 321L273 329L266 323L266 321ZM283 340L291 348L283 340ZM63 353L64 354L56 361L63 353ZM305 363L314 372L305 363ZM326 385L335 394L326 385ZM345 405L356 416L345 405ZM397 459L401 462L401 464L383 464L400 463L397 459ZM20 461L112 462L20 461ZM248 463L264 464L248 463Z"
              />
            </g>
          </svg>
          <span>RojFresh</span>
        </div>
        <ConnectionIllustration kind={kind} restored={restored} />
        <div className={styles.message}>
          <p className={styles.eyebrow}>
            {kind === "network" ? "Connection interrupted" : "Page recovery"}
          </p>
          <h1>{copy[kind].heading}</h1>
          <p className={styles.description}>{copy[kind].description}</p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            onClick={attempt}
            disabled={busy || pending}
          >
            <RotateCw
              size={18}
              aria-hidden="true"
              className={busy || pending ? styles.spin : undefined}
            />
            {busy || pending ? "Trying again…" : "Try Again"}
          </button>
          <Link className={styles.secondary} href="/" prefetch={false}>
            <ArrowLeft size={18} aria-hidden="true" /> Back to Home
          </Link>
        </div>
        <p className={styles.status} role="status">
          {restored ? "Connection restored. Retrying…" : ""}
        </p>
        <a className={styles.support} href="mailto:hello@rojfresh.in">
          <Headset size={17} aria-hidden="true" /> {<LocalizedText>{"Contact Support"}</LocalizedText>}
        </a>
        <p className={styles.tagline}>Freshness is worth the wait.</p>
      </div>
    </main>
  );
}
