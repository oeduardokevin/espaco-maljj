/** Links públicos do perfil do Espaço Maljj no Google (avaliações). */
export interface GoogleInfo { place_id: string; rating: number | null; count: number | null }

export const googleReviewsUrl = (placeId: string) => `https://search.google.com/local/reviews?placeid=${encodeURIComponent(placeId)}`;
export const googleWriteReviewUrl = (placeId: string) => `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;

/** "5,0" — nota com uma casa, no formato brasileiro. */
export const ratingText = (r: number | null | undefined) => (r == null ? "" : Number(r).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
export const reviewsText = (n: number | null | undefined) => (n == null ? "" : `${n} ${n === 1 ? "avaliação" : "avaliações"}`);
