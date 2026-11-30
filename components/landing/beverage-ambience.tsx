/** Outline drinkware sitting behind the landing page. */
export function BeverageAmbience() {
  return (
    <div className="beverage-ambience" aria-hidden>
      <div className="drink-art drink-wine">
        <svg viewBox="0 0 120 150" fill="none">
          <path className="drink-draw" d="M34 14H86L82 47C80 65 72 78 60 85C48 78 40 65 38 47L34 14Z" />
          <path className="drink-draw drink-detail" d="M37 46C50 51 70 51 83 46" />
          <path className="drink-draw" d="M60 85V124M42 127H78" />
          <path className="drink-draw drink-detail" d="M47 20C53 24 67 24 73 20" />
        </svg>
      </div>
      <div className="drink-art drink-beer">
        <svg viewBox="0 0 120 150" fill="none">
          <path className="drink-draw" d="M29 39H78V113C78 119 73 124 67 124H40C34 124 29 119 29 113V39Z" />
          <path className="drink-draw" d="M78 54H88C101 54 105 64 105 78C105 92 99 101 86 101H78" />
          <path className="drink-draw drink-detail" d="M30 47C42 43 64 43 77 47" />
          <path className="drink-draw drink-detail" d="M39 33C34 25 43 19 50 24C53 13 67 14 70 25C80 21 87 31 80 39" />
          <path className="drink-draw drink-detail" d="M45 69V86M60 64V91" />
          <path className="drink-draw" d="M40 132H68" />
        </svg>
      </div>
      <div className="drink-art drink-coffee">
        <svg viewBox="0 0 150 130" fill="none">
          <path className="drink-draw drink-detail" d="M49 34C39 25 55 20 48 10M72 34C62 25 78 20 71 10M95 34C85 25 101 20 94 10" />
          <path className="drink-draw" d="M26 43H105V82C105 99 93 111 76 111H55C38 111 26 99 26 82V43Z" />
          <path className="drink-draw" d="M105 54H117C133 54 133 89 117 89H105" />
          <path className="drink-draw drink-detail" d="M32 51H99" />
          <path className="drink-draw" d="M17 119C42 126 89 126 116 119" />
        </svg>
      </div>
      <div className="drink-art drink-tea">
        <svg viewBox="0 0 150 135" fill="none">
          <path className="drink-draw drink-detail" d="M49 28C40 19 56 15 49 6M76 28C67 19 83 15 76 6M103 28C94 19 110 15 103 6" />
          <path className="drink-draw" d="M30 42H106L99 82C97 96 86 105 70 105H65C49 105 38 96 36 82L30 42Z" />
          <path className="drink-draw" d="M106 53H117C132 53 132 83 116 83H102" />
          <path className="drink-draw drink-detail" d="M37 51C55 56 83 56 101 51" />
          <path className="drink-draw" d="M21 114C43 123 93 123 116 114" />
          <path className="drink-draw drink-detail" d="M76 47L89 68L76 80L64 68L76 47Z" />
        </svg>
      </div>
    </div>
  );
}
