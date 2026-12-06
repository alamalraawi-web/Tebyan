import { useId } from "react";
import "./SpecialistAssistantVisuals.css";

// Pure visual copies of the existing Tibyan assistant. No requests, history, or launcher effects.
export function AssistantAvatar(props) {
  const { className = "", ...rest } = props || {};

  return (
    <span
      className={`tibyan-specialist-ai3d-icon ${className}`.trim()}
      aria-hidden="true"
      {...rest}
    >
      <span className="tibyan-specialist-ai3d-scene">
        <span className="tibyan-specialist-ai3d-head">
          <span className="tibyan-specialist-ai3d-face tibyan-specialist-ai3d-front">
            <span className="tibyan-specialist-ai3d-screen">
              <span className="tibyan-specialist-ai3d-eyes">
                <i className="tibyan-specialist-ai3d-eye left" />
                <i className="tibyan-specialist-ai3d-eye right" />
              </span>
              <span className="tibyan-specialist-ai3d-mouth">
                <i />
              </span>
            </span>
            <span className="tibyan-specialist-ai3d-shine" />
          </span>

          <span className="tibyan-specialist-ai3d-face tibyan-specialist-ai3d-back">
            <span className="tibyan-specialist-ai3d-back-ring" />
            <span className="tibyan-specialist-ai3d-back-dot" />
          </span>

          <span className="tibyan-specialist-ai3d-face tibyan-specialist-ai3d-left">
            <span className="tibyan-specialist-ai3d-side-detail" />
          </span>

          <span className="tibyan-specialist-ai3d-face tibyan-specialist-ai3d-right">
            <span className="tibyan-specialist-ai3d-side-detail" />
          </span>

          <span className="tibyan-specialist-ai3d-face tibyan-specialist-ai3d-top" />

          <span className="tibyan-specialist-ai3d-ear left">
            <span />
          </span>
          <span className="tibyan-specialist-ai3d-ear right">
            <span />
          </span>

          <span className="tibyan-specialist-ai3d-band" />
          <span className="tibyan-specialist-ai3d-mic-arm" />
          <span className="tibyan-specialist-ai3d-mic-tip" />
        </span>
      </span>
    </span>
  );
}

export function AssistantCloseIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function AssistantSendIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" {...props}>
      <path d="m22 2-7 20-4-9-9-4 20-7Z" />
      <path d="M22 2 11 13" />
    </svg>
  );
}

function LabIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}>
      <path d="M9 3h6M10 3v6l-5.3 8.8A2 2 0 0 0 6.4 21h11.2a2 2 0 0 0 1.7-3.2L14 9V3" />
      <path d="M7.5 16h9M10 13h4" />
    </svg>
  );
}

function NutritionIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}>
      <path d="M4 11h16a8 8 0 0 1-16 0Z" />
      <path d="M8 7c1.5-2 3.5-2 5-4M14 8c1-1.8 2.8-2.2 4-3.5M7 19h10" />
    </svg>
  );
}

function PharmacyIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}>
      <path d="m8.5 4.5 11 11a4.24 4.24 0 0 1-6 6l-11-11a4.24 4.24 0 1 1 6-6Z" />
      <path d="m7 15 8-8" />
    </svg>
  );
}

function ConsultationIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}>
      <path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z" />
      <path d="M8 13h3v3H8zM14 13h2M14 16h2" />
    </svg>
  );
}

function StethoscopeIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}>
      <path d="M6 3v5a6 6 0 0 0 12 0V3" />
      <path d="M6 3H4M18 3h2M12 14v2a5 5 0 0 0 10 0v-1" />
      <circle cx="21" cy="12" r="2" />
    </svg>
  );
}

function ClipboardIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" {...props}>
      <path d="M9 5H6a2 2 0 0 0-2 2v13h16V7a2 2 0 0 0-2-2h-3" />
      <path d="M9 3h6v4H9zM8 12l1.5 1.5L12 11M14 12h3M8 17l1.5 1.5L12 16M14 17h3" />
    </svg>
  );
}

function AssistantBrandLogo({ className = "" }) {
  const logoId = "tibyan-specialist-" + useId().replace(/:/g, "");
  return (
    <svg
      viewBox="70 180 520 520"
      role="img"
      aria-labelledby={`${logoId}-tibyan-logo-title ${logoId}-tibyan-logo-description`}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="geometricPrecision"
    >
      <title id={`${logoId}-tibyan-logo-title`}>شعار مشروع تبيان الطبي</title>
      <desc id={`${logoId}-tibyan-logo-description`}>
        شعار طبي يجمع الصليب ونبض القلب والإنسان والورقة الصحية.
      </desc>

      <defs>
        <linearGradient
          id={`${logoId}-tibyan-main-gradient`}
          x1="330"
          y1="205"
          x2="230"
          y2="650"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#16c9ca" />
          <stop offset="0.24" stopColor="#0796d7" />
          <stop offset="0.58" stopColor="#0874d6" />
          <stop offset="1" stopColor="#073fbd" />
        </linearGradient>

        <linearGradient
          id={`${logoId}-tibyan-blue-swoosh`}
          x1="520"
          y1="290"
          x2="400"
          y2="555"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#0876df" />
          <stop offset="0.52" stopColor="#075dca" />
          <stop offset="1" stopColor="#0879d6" />
        </linearGradient>

        <linearGradient
          id={`${logoId}-tibyan-green-gradient`}
          x1="525"
          y1="330"
          x2="300"
          y2="645"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#49d78b" />
          <stop offset="0.48" stopColor="#27c79b" />
          <stop offset="1" stopColor="#00a9b5" />
        </linearGradient>

        <linearGradient
          id={`${logoId}-tibyan-main-shine`}
          x1="258"
          y1="205"
          x2="330"
          y2="405"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#62e8e4" stopOpacity="0.4" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>

        <radialGradient
          id={`${logoId}-tibyan-head-gradient`}
          cx="0"
          cy="0"
          r="1"
          gradientTransform="translate(383 291) rotate(52) scale(65)"
        >
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.72" stopColor="#ffffff" />
          <stop offset="1" stopColor="#eef7fb" />
        </radialGradient>

        <filter
          id={`${logoId}-tibyan-logo-shadow`}
          x="-30%"
          y="-30%"
          width="160%"
          height="175%"
          colorInterpolationFilters="sRGB"
        >
          <feDropShadow
            dx="0"
            dy="16"
            stdDeviation="14"
            floodColor="#075c9e"
            floodOpacity="0.2"
          />
        </filter>

        <filter
          id={`${logoId}-tibyan-pulse-glow`}
          x="-30%"
          y="-60%"
          width="160%"
          height="220%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="2.3" result="pulseBlur" />
          <feMerge>
            <feMergeNode in="pulseBlur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <g>
        {/* الصليب الطبي والجسم الأزرق في كتلة واحدة */}
        <path
          d="M398 205
             L319 201 L267 201
             C250 201 238 208 228 222
             C224 229 226 249 226 326
             L124 326
             C104 326 87 343 87 364
             L87 495
             C87 517 104 534 125 534
             L226 536
             L226 616
             C207 632 195 645 190 667
             C222 638 253 626 276 614
             C321 591 344 559 352 512
             C356 479 343 430 316 380
             C308 365 301 354 298 344
             C324 360 346 368 373 368
             C400 368 417 356 424 337
             C430 320 422 296 422 270
             L422 240
             C422 219 412 205 398 205
             Z

             M382 273
             C405 273 423 289 423 309
             C423 330 405 345 388 345
             C368 345 354 330 354 309
             C354 288 369 273 382 273
             Z"
          fill={`url(#${logoId}-tibyan-main-gradient)`}
          fillRule="evenodd"
          clipRule="evenodd"
        />

        {/* لمعان علوي ناعم مطابق لطابع الصورة */}
        <path
          d="M398 205
             L319 201 L267 201
             C246 201 228 218 228 239
             L228 326
             C278 324 327 333 365 355
             C391 369 418 353 424 331
             C429 309 422 287 422 240
             C422 219 412 205 398 205Z"
          fill={`url(#${logoId}-tibyan-main-shine)`}
        />

        {/* نبض القلب المتحرك */}
        <path
          className="tibyan-heartbeat"
          d="M87 436
             H178
             L195 410
             L222 492
             L250 366
             L276 470
             L289 436
             H339"
          fill="none"
          stroke="#ffffff"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* الرأس الأبيض */}
        <circle
          className="tibyan-head"
          cx="388"
          cy="309"
          r="36"
          fill={`url(#${logoId}-tibyan-head-gradient)`}
        />

        {/* القوس الأزرق الطويل */}
        <path
          className="tibyan-blue-arc"
          d="M535 287
             C503 319 470 352 445 380
             C424 404 409 427 400 456
             C390 490 394 526 410 558
             C403 526 408 491 419 458
             C433 420 463 385 501 344
             Z"
          fill={`url(#${logoId}-tibyan-blue-swoosh)`}
        />

        {/* الورقة والقوس السفلي الأخضر */}
        <path
          className="tibyan-leaf"
          d="M529 333
             C515 350 507 362 502 369
             C481 397 461 419 448 437
             C432 458 423 482 421 508
             C420 524 421 539 424 551
             C441 539 459 520 470 508
             C485 491 495 470 501 453
             C505 442 507 442 505 453
             C501 476 489 505 470 529
             C452 551 431 570 406 584
             C370 604 322 620 271 638
             L271 644
             C339 634 395 619 441 602
             C485 585 519 558 540 527
             C560 497 566 463 562 428
             C560 390 547 355 529 333
             Z"
          fill={`url(#${logoId}-tibyan-green-gradient)`}
        />

        {/* الفاصل الأبيض داخل الورقة */}
        <path
          className="tibyan-leaf-vein"
          d="M505 448
             C494 478 478 506 456 531
             C444 544 433 553 424 558"
          fill="none"
          stroke="#ffffff"
          strokeWidth="8"
          strokeLinecap="round"
        />

        {/* لمعان رفيع في الذيل السفلي */}
        <path
          d="M284 639
             C333 627 373 613 407 596"
          fill="none"
          stroke="#ffffff"
          strokeWidth="3"
          strokeLinecap="round"
          strokeOpacity="0.34"
        />
      </g>
    </svg>
  );
}

export function AssistantBackdrop() {
  return <div className="tibyan-specialist-chat-center-logo" aria-hidden="true">
    <div className="tibyan-specialist-chat-center-orbit">
      {[
        { Icon: StethoscopeIcon, angle: 0 },
        { Icon: ClipboardIcon, angle: 60 },
        { Icon: LabIcon, angle: 120 },
        { Icon: PharmacyIcon, angle: 180 },
        { Icon: ConsultationIcon, angle: 240 },
        { Icon: NutritionIcon, angle: 300 },
      ].map(({ Icon, angle }, index) => <span key={index} className="tibyan-specialist-chat-center-orbit-slot" style={{ transform: `rotate(${angle}deg)` }}>
        <span className="tibyan-specialist-chat-center-orbit-runner"><span className="tibyan-specialist-chat-center-orbit-icon" style={{ transform: `rotate(${-angle}deg)` }}><Icon/></span></span>
      </span>)}
    </div>
    <AssistantBrandLogo className="tibyan-specialist-chat-center-logo-svg"/>
  </div>;
}
