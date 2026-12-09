# Paket oynatıcısı (haluku 0.6.6)

Bu klasörde, haluku'nun dışa aktardığı paketlerdeki (LMS'e yüklenen `index.html`) oynatıcının en güncel hâli var:

**0.6.6** = haluku **0.6.5** oynatıcısı + LMS iframe'i içinde oynat/duraklat ve ses sorununu gideren **H5P gibi açılış** düzeltmesi.

Bu dosyalar bir paketten çıkarıldı; kaynak kodu değil. 0.6.5 kaynağı (editör, dışa aktarma, LMS bağlantısı) henüz bu depoda yok; iş bilgisayarında duruyor. Depodaki `src/` klasörü 0.1.0 sürümü.

| Dosya | İçerik |
|---|---|
| `oynatici.js` | Oynatıcı betiği (paketteki ikinci `<script>` bloğu) |
| `oynatici.css` | Oynatıcı stilleri (paketteki `<style>` bloğu) |
| `ornek.html` | Bu iki dosyayı kullanan örnek paket. Ders içeriği yok, YouTube'un örnek videosu kullanılır. |
| `h5p-acilis-duzeltmesi.patch` | 0.6.5'ten 0.6.6'ya yapılan değişikliklerin tamamı. 0.6.5 kaynağına uygulanmalı. |

## Sorun

Paket LMS'te bir iframe içinde açılınca (LMS sayfası paketi aynı adresten bir iframe ile çağırıyor):

- oynat düğmesi videoyu başlatmıyor ya da video sessiz başlıyordu;
- ses açılınca Chrome videoyu durduruyordu: `Unmuting failed and the element was paused instead because the user didn't interact with the document before.`;
- "Videonun ortasına tıklayın" uyarıları ve "🔇 Sesi aç" düğmesi çıkıyordu.

Aynı sayfa yeni sekmede sorunsuzdu.

## Neden

Tarayıcı, YouTube çerçevesinin sesli oynatmasına ve sonradan sesi açmasına ancak kullanıcı o çerçeveyle ya da izni ona devreden üst sayfalarla etkileşime girdiyse izin verir. Bu izin LMS'teki iframe zincirinde YouTube'a ulaşmıyordu. Büyük olasılıkla sunucunun gönderdiği bir izin başlığı engelliyor; dışarıdan doğrulanamadı.

Oynatıcıdaki izin denetimi de yanlıştı. `allowsFeature("autoplay", "https://www.youtube.com")`, sunucu başlığında youtube.com açıkça yazılmadıkça her iframe'de `false` döner. Bu yüzden oynatıcı her iframe'de "önce videoya tıklayın" moduna geçiyordu.

## Çözüm: H5P gibi açılış

H5P'nin etkileşimli videosu gibi:

1. Açılışta yalnızca YouTube'un kendi başlangıç ekranı görünür: video görseli, ortada kırmızı ▶. Bizim kontrol çubuğumuz, "İçerik" menüsü ve kartlar gizlidir. Kontrol çubuğunun yeri boş tutulur, sayfa kaymaz.
2. Öğrenci kırmızı ▶'a basar. Bu tıklama doğrudan YouTube çerçevesine gittiği için video her ortamda **sesli** başlar.
3. Bu tıklamadan sonra izin YouTube çerçevesinde kalıcıdır. Bizim arayüz değişmeden gelir; oynat/duraklat, ses, ileri/geri, sorudan sonra devam her ortamda çalışır.

Kaldırılanlar:
- izin tahmini (`canDelegateAutoplay`),
- sessiz başlatma ve "🔇 Sesi aç" düğmesinin gösterilmesi,
- "videonun ortasına tıklayın" yazılı uyarı ve bildirimleri. Gerekirse yalnızca YouTube'un ▶ düğmesinin çevresinde yazısız bir halka belirir; metin yalnızca ekran okuyucular içindir.

Açılışta YouTube'un önceki oturumdan hatırladığı "sessiz" durumu da sıfırlanır. Davranış LMS'te, yeni sekmede ve telefonda aynıdır.

## Kullanım

- **0.6.5 kaynağını 0.6.6 yapma:** `h5p-acilis-duzeltmesi.patch` dosyasını iş bilgisayarındaki Claude oturumuna verip "oynatıcı kaynağına uygula ve sürümü 0.6.6 yap" deyin. Sürüm numarası kaynakta da (ör. `package.json`) 0.6.6 olmalı ki dışa aktarılan paketler 0.6.6 yazsın. Ardından paketleri yeniden dışa aktarın.
- **Var olan bir paketi elle düzeltme:** Paketteki `<style>` bloğunun içini `oynatici.css` ile, ikinci `<script>` bloğunun içini `oynatici.js` ile değiştirin. Proje verisini taşıyan ilk `<script>` bloğuna dokunmayın.
- **Deneme:** `ornek.html` bir web adresinden açılmalıdır, çünkü `file://` ile YouTube çalışmaz. Depo kökünde `npx playwright test e2e/paket-oynatici.spec.ts` komutu, açılışı LMS iframe'inde ve yeni sekmede sahte bir YouTube ile sınar. Sahte oynatıcı en kötü durumu taklit eder: kendi düğmelerimizle başlatma engellidir. Bu test 0.6.5 oynatıcısıyla başarısız olur, 0.6.6 ile geçer.
