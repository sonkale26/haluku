# haluku kurulumu (Windows)

haluku bilgisayarınızda çalışır. İnternet yalnızca YouTube videolarını oynatmak için gerekir. Sunucu, veritabanı ya da ücretli bir hizmet kullanılmaz.

İki kurulum yolu var. Önce **A yolunu** deneyin; olmazsa **B yolu** her zaman çalışır.

| | A yolu: Claude Desktop eklentisi (önerilen) | B yolu: baslat.bat |
|---|---|---|
| Ne gerekir | Claude Desktop | Node.js (ZIP sürümü, yönetici yetkisi gerekmez) |
| Claude ile öneri | Doğrudan: Claude'a yazarsınız, öneriler editöre düşer | Kopyala-yapıştır |
| Editör ne zaman açık | Claude Desktop açıkken | baslat.bat penceresi açıkken |

---

## A yolu: Claude Desktop eklentisi

1. **`haluku.mcpb` dosyasını Claude Desktop ile açın.**
   - Çift tıkladığınızda Windows "bu dosyayı hangi uygulamayla açmak istersiniz" diye sorarsa listeden **Claude**'u seçin (Claude Desktop budur), sonra **Install** (Yükle) deyin.
   - Kurulum penceresi çıkmazsa: Claude Desktop → **Ayarlar (Settings) → Extensions → Advanced settings → Install Extension…** yolundan dosyayı seçin.
   - "Doğrulanmamış eklenti" uyarısı çıkabilir. Eklentiyi kendimiz yaptığımız için normaldir.
2. Kurulumda iki ayar sorulur, ikisini de boş/varsayılan bırakabilirsiniz:
   - **Veri klasörü:** Boş bırakılırsa projeler `Belgeler\haluku` klasörüne kaydedilir.
   - **Editör portu:** Varsayılan `5178`.
3. Tarayıcıda (Chrome ya da Edge) **http://localhost:5178** adresini açın.
   - Sağ üstte **"Claude bağlantısı açık"** yazısını görmelisiniz.
   - Sayfa açılmazsa Claude Desktop'ı tamamen kapatıp (sistem tepsisinden de çıkın) yeniden açın.

`haluku.mcpb` dosyası depoda yoktur; `npm run pack:mcpb` komutuyla `build/haluku.mcpb` olarak üretilir.

> Editör, Claude Desktop açık olduğu sürece çalışır. Claude Desktop'ı kapatırsanız editör de kapanır.

## B yolu: baslat.bat (Claude Desktop eklentisi kullanılamazsa)

1. Bu klasörü bilgisayarınıza alın (GitHub'dan **Code → Download ZIP** ya da `haluku.zip`), ör. `Belgeler\haluku-uygulama` klasörüne çıkarın.
2. [nodejs.org/en/download](https://nodejs.org/en/download) adresinden **Windows için ZIP** (x64, LTS) sürümünü indirin.
3. İndirilen ZIP'in içindeki klasörü `haluku-uygulama` klasörüne çıkarın ve adını **`node`** yapın.
   Sonuçta `haluku-uygulama\node\node.exe` dosyası olmalı.
4. **`baslat.bat`** dosyasına çift tıklayın. Editör tarayıcıda kendiliğinden açılır.
   - Siyah pencere açık kaldığı sürece editör çalışır.
   - Windows "bilinmeyen uygulama" uyarısı gösterirse **Ek bilgi → Yine de çalıştır** deyin.

---

## Kullanım

### 1. Proje oluşturma
Ana sayfada YouTube bağlantısını yapıştırın ve **Proje oluştur**'a basın. `watch?v=`, `youtu.be/` ve `shorts/` gibi tüm bağlantı biçimleri kabul edilir.

### 2. Editörde elle ekleme
1. Videoyu öğe eklemek istediğiniz ana getirin.
2. **+ Soru**, **+ Pop-up** ya da **+ Yer imi** düğmesine basın; zaman kendiliğinden dolar.
3. Formu doldurup **Kaydet**'e basın.

Öğe türleri:
- **Soru:** Tek doğru, çok doğru ya da doğru/yanlış. Doğru ve yanlış cevap için geri bildirim yazılabilir.
  - "Yanlış cevapta tekrar izletilecek yer" ile öğrenciyi ilgili bölüme geri gönderebilirsiniz.
  - **Zorunlu** sorular cevaplanmadan ileri sarılamaz.
- **Pop-up:** Belirli bir süre panelde görünen bilgi kartı. İsterseniz videoyu durdurur ve bağlantı içerebilir.
- **Yer imi:** Bölüm başlığı. İzleyici "Bölümler" listesinden o ana atlayabilir.

Düzenlemek için öğe listesindeki **Düzenle**'ye ya da zaman çizelgesindeki işarete tıklayın.

### 3. Claude'dan öneri alma
Önce editörün **Video metni** kutusuna videonun metnini yapıştırıp **Metni kaydet**'e basın. Metni doğrudan Claude sohbetine de yapıştırabilirsiniz.

**A yolunda** Claude Desktop'ta yeni bir sohbet açıp örneğin şunları yazın:
- `haluku'daki projelerimi listele`
- `haluku'daki "Fotosentez" projesine metne göre 6 soru öner`
- `Aynı projeye bölüm başlıkları (yer imi) ve önemli terimler için pop-up öner`
- `3. soruyu biraz daha zorlaştır` ya da `pop-up önerilerini sil`

Claude ilk kullanımda araçlara izin ister; **İzin ver** deyin. Öneriler editörde mor **Öneriler** bölümüne düşer. Her birini **Onayla**, **Düzenle** ya da **Sil**. Onaylamadığınız hiçbir şey projeye girmez.

**B yolunda:**
1. Editörde **Claude için istem** → **Kopyala**'ya basın.
2. Metni Claude'a yapıştırın.
3. Claude'un verdiği JSON cevabını **Cevabı içe aktar** ile ekleyin.

> **Zaman bilgisi önemli:**
> - Altyazı dosyası (SRT/VTT) ya da "0:15 …" biçiminde zamanlı metin verirseniz sorular doğru saniyeye yerleşir.
> - Düz metinde konumlar tahminidir; öneride **Konum tahmini** etiketi görünür, zamanı kontrol edin.
> - Kendi videonuzun altyazısını YouTube Studio'dan indirebilirsiniz.

### 4. Önizleme
**Önizle ▶** izleyicinin göreceği ekranı açar:
- Video soruda durur, cevap alınınca devam eder.
- Bilgi kartları ve bölümler videonun yanındaki panelde görünür.
- YouTube kuralları gereği videonun üstüne hiçbir şey konmaz.

### Verileriniz nerede?
Her proje `Belgeler\haluku\<proje-adı>\` altındadır:
- `proje.json`: sorular, pop-up'lar ve yer imleri
- `oneriler.json`: onay bekleyen öneriler
- `metin.txt`: video metni

Silinen projeler `Belgeler\haluku\_silinenler` klasörüne taşınır. Bu klasörü yedekleyebilir ya da OneDrive ile eşitleyebilirsiniz.

---

## Sorun giderme

| Belirti | Çözüm |
|---|---|
| `localhost:5178` açılmıyor | **A yolu:**<br>• Claude Desktop'ı tamamen kapatıp açın.<br>• Ayarlar → Extensions'ta haluku'nun açık olduğunu kontrol edin.<br><br>**B yolu:** baslat.bat penceresi açık mı? |
| "Port kullanımda" | Başka bir program 5178'i kullanıyor. Eklenti ayarlarından portu değiştirin (ör. 5180) ve o adresi açın. |
| Video açılmıyor, **hata 153** | Sayfayı mutlaka `http://localhost:5178` adresinden açın; HTML dosyasına çift tıklamayın. Tarayıcıdaki reklam/gizlilik eklentisi adres bilgisini (Referer) siliyorsa bu site için kapatın. |
| "Video sahibi izin vermiyor" (101/150) | Video başka sitelerde oynatılamıyor; başka bir video seçin. |
| "Video yüklenemedi" | İş ağı YouTube'u engelliyor olabilir; BT biriminden `youtube.com` için izin isteyin. |
| Proje kaydedilemiyor | Windows **Denetimli klasör erişimi** Belgeler'e yazmayı engelliyor olabilir. Eklenti ayarlarından veri klasörünü başka bir yere alın ya da BT'den izin isteyin. |
| Claude, haluku araçlarını görmüyor | Claude Desktop'ı yeniden başlatın. Şirket hesabında eklentiler yönetici tarafından kapatılmış olabilir; o durumda B yolunu kullanın. |
