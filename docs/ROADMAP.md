# haluku: Yol Haritası

YouTube bağlantısı üzerinden videolara bilgi kontrolü soruları, pop-up bilgi kartları ve yer imleri eklenen, eğitmenlerin ve kurumların (LMS) kullanabileceği bir yapı.

## Alınan kararlar

| Konu | Karar |
|---|---|
| Kullanıcılar | Proje sahibi, eğitmenler, kurumlar (LMS) |
| Dağıtım | LMS ve web sayfalarına iframe ile gömme |
| Soruların amacı | Pekiştirme. LMS'te cevap kontrolü ileride sunucuya taşınacak. |
| Öğe ekleme | Kullanıcı **editörden elle** yer imi, soru ve pop-up ekler. **Claude** da video metninden soru tipini ve yerini kendisi seçerek önerir; kullanıcı kontrol edip düzenler ve onaylar. |
| Ürün | İleride herkese açık ürün. Şimdilik bilgisayarda, ücretsiz. |
| Video kaynağı | Şimdilik yalnızca YouTube |
| Yapay zekâ | Şimdilik Claude API yerine Claude Desktop (mevcut abonelik, ek ücret yok) |
| Kod | GitHub: `sonkale26/haluku` |

## Tasarımı belirleyen kurallar

- **Videonun üstüne hiçbir şey konmaz.** YouTube geliştirici kuralları, gömülü oynatıcının önüne katman ya da görsel öğe koymayı yasaklıyor. Bu yüzden sorular ve kartlar videonun yanındaki (mobilde altındaki) panelde gösterilir. Oynatıcı en az 200×200 px olmalı.
- **Hata 153:** YouTube oynatıcısı sayfanın adres bilgisini (Referer) istiyor. Bu nedenle sayfa `http://localhost` üzerinden açılır, dosyaya çift tıklanarak açılamaz. SCORM/iframe paketleri de bir web adresinden sunulmalı.
- **Transkript:** YouTube, altyazı indirmeye API ile yalnızca video sahibine izin veriyor; başkasının videosundan metin kazımak kurallara aykırı. Metni kullanıcı verir. Zamanlı metin (SRT/VTT) varsa sorular doğru saniyeye yerleşir.
- **YouTube verisi:** Başlık ve küçük resim gibi veriler en geç 30 günde bir yenilenmeli; kalıcı olarak video kimliği tutulur.

## Aşama 1: Yerel ve ücretsiz (şimdi)

```
PC
 ├─ Claude Desktop ── haluku eklentisi (.mcpb, Claude Desktop'ın Node.js'iyle çalışır)
 │                     ├─ yerel web sunucusu → tarayıcıda editör + izleyici önizlemesi (localhost:5178)
 │                     └─ Claude için araçlar (MCP) → öneriler
 └─ Belgeler\haluku\<proje>\  proje.json · oneriler.json · metin.txt
```

| Faz | İçerik | Durum |
|---|---|---|
| 0 | **Yürüyen iskelet:** Uçtan uca çalışan en basit sürüm.<br>• Link → proje<br>• Editörde elle soru, pop-up ve yer imi ekleme<br>• Claude önerileri ve onay akışı<br>• İzleyici önizlemesi<br>• Eklenti paketi ve `baslat.bat`<br>• İş bilgisayarında kurulum | **Tamamlandı (v0.1.0)**; iş bilgisayarında `localhost:5178` çalışıyor |
| 1 | **Oynatıcıyı olgunlaştırma:**<br>• Klavye kısayolları, erişilebilirlik denetimi<br>• Kaldığı yerden devam<br>• Farklı tarayıcı ve cihazlarda test | Sırada |
| 2 | **Editörü olgunlaştırma:**<br>• Zaman çizelgesinde sürükleyerek konum değiştirme ve yakınlaştırma<br>• Geri al/yinele<br>• Kopyala/yapıştır<br>• "0:00 Giriş" listesinden toplu yer imi<br>• SRT/VTT dosyası yükleme | |
| 3 | **Claude entegrasyonunu derinleştirme:**<br>• Hazır istek şablonları<br>• Soru sayısı, zorluk ve hedef kitle ayarları<br>• Öneri kalitesi için örnek videolarla deneme seti | |
| 4 | **Ücretsiz yayın:**<br>• SCORM 1.2/2004 paketi: LMS'e yüklenir, puan ve tamamlama LMS'e gider<br>• iframe için statik paket: kurum sunucusu ya da GitHub Pages | |

## Aşama 2: Bulut ve herkese açık ürün (ileride, ücretli)

- **Hesaplar ve yayınlama:** Hesaplar, kurum ve eğitmen rolleri; yayınlama ve paylaşım linkleri.
- **Sunucu tarafı:** Veritabanı (ör. Supabase/PostgreSQL); cevapların sunucuda kontrolü ve kaydı.
- **LMS:** LTI 1.3 (Moodle, Canvas, Blackboard, D2L) ve not aktarımı; cmi5 ve xAPI.
- **Yapay zekâ:** Claude API ile tek tıkla öneri üretimi, hesap başına kullanım limitiyle.
- **Raporlar:** Tamamlama, soru bazında doğru oranı, çeldirici analizi, videonun bırakıldığı noktalar.
- **Ürünleşme:** Ödeme, KVKK/GDPR süreçleri, erişilebilirlik denetimi (WCAG 2.2 AA).

**Geçiş kolay tasarlandı:** Veri modeli ve izleyici ekranı aynı kalır. Yalnızca iki parça değişir:
- Depolama: klasör → veritabanı
- Yapay zekâ bağlantısı: Claude Desktop → Claude API
