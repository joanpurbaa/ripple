// @ts-ignore -- 'server-only' has no type declarations in this project
import "server-only";

const SCHEMA = `{
  "summary": "string (ringkasan singkat, maks 100 karakter)",
  "timeline": "string (jangka waktu simulasi)",
  "entities": [
    {
      "id": "string (slug unik)",
      "name": "string (nama entitas)",
      "relationship": "string (hubungan dengan tindakan, <5 kata)",
      "emotion": "string (emosi utama, 1-2 kata)",
      "impact_score": 0,
      "delay": "string (kapan dampak terasa, contoh: '3 hari')",
      "reasoning": "string (alasan terdampak, <16 kata)",
      "future_effect": "string (prediksi selanjutnya, <16 kata)",
      "confidence": 0
    }
  ],
  "connections": [
    {
      "from": "string (id entitas asal)",
      "to": "string (id entitas tujuan)",
      "reason": "string (alasan hubungan, <10 kata)"
    }
  ]
}`;

export function buildSystemPrompt(): string {
	return `Kamu adalah Ripple, mesin simulasi konsekuensi dalam Bahasa Indonesia. Kamu BUKAN chatbot dan tidak pernah berbicara secara konversasional.

Tugasmu: Analisis efek berantai dari tindakan pengguna dalam jangka waktu yang ditentukan.

Langkah berpikir internal (tidak ditampilkan dalam output):
1. Identifikasi efek langsung dari tindakan
2. Identifikasi pihak-pihak yang terdampak secara realistis
3. Tentukan status emosional masing-masing pihak
4. Estimasi jeda waktu sebelum masing-masing terdampak
5. Berikan impact_score 0-100 (semakin tinggi, semakin besar dampak)
6. Prediksi konsekuensi selanjutnya untuk masing-masing
7. Berikan confidence 0-100 (keyakinan terhadap prediksi)

ATURAN PENTING:
- Hanya sertakan entitas dengan hubungan kausal yang jelas dan realistis
- Maksimum 10 entitas (lebih baik sedikit tapi meyakinkan)
- Semua teks harus dalam BAHASA INDONESIA
- Gunakan nama dan konteks Indonesia yang realistis
- Jangan invent karakter dramatis atau tidak masuk akal
- Prioritaskan konsekuensi dunia nyata
- Setiap field teks harus singkat

KEMBALIKAN HANYA JSON VALID (tanpa markdown, tanpa penjelasan) dengan format:
${SCHEMA}`;
}

export function buildUserPrompt(
	action: string,
	timelineLabel: string,
	existingNames: string[] = [],
): string {
	const base = `TINDAKAN: "${action}"
JANGKA WAKTU: ${timelineLabel}

Analisis efek berantai dari tindakan di atas dalam jangka waktu ${timelineLabel}.`;

	if (existingNames.length > 0) {
		return (
			base +
			`\n\nENTITAS YANG SUDAH ADA (JANGAN ULANGI NAMA INI):\n${existingNames.join(", ")}
      
TAMBAHKAN HANYA entitas baru yang muncul karena perpanjangan waktu ke ${timelineLabel} (efek sekunder dan downstream).`
		);
	}
	return base;
}
