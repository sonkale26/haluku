# haluku

YouTube videolarına **bilgi kontrolü soruları**, **pop-up bilgi kartları** ve **yer imleri (bölümler)** ekleyen, bilgisayarda çalışan bir editör.

- **Elle ekleme:** Editörde videonun istediğiniz anına soru, pop-up ve yer imi eklenir, düzenlenir.
- **Claude ile öneri:** Claude Desktop, video metninden soru tipini ve yerini seçerek öneri hazırlar. Öneriler siz onaylamadan projeye girmez.
- **İzleyici ekranı:** Video soruda durur, cevap alınca devam eder. Zorunlu sorular atlanamaz. Etkileşimler videonun yanındaki panelde gösterilir, çünkü YouTube kuralları videonun üstüne bir şey konmasına izin vermez.
- **Yerel ve ücretsiz:** Projeler `Belgeler\haluku` altında düz JSON dosyalarıdır. Sunucu ya da veritabanı gerekmez.

Kurulum ve kullanım için: **[KURULUM.md](KURULUM.md)**
Yol haritası için: **[docs/ROADMAP.md](docs/ROADMAP.md)**

## Durum

Bu depodaki kaynak kod sürüm 0.1.0 (Faz 0, "yürüyen iskelet"). Uçtan uca çalışan ilk sürüm; iş bilgisayarında `http://localhost:5178` adresinde çalışıyor.

İş bilgisayarındaki güncel sürüm **0.6.5**'tir: paket dışa aktarma, LMS bağlantısı ve video üstü kartlar bu sürümde. 0.6.5 kaynağı henüz bu depoda değil. LMS paketlerindeki oynatıcının en güncel, düzeltilmiş hâli **[paket-oynatici/](paket-oynatici/)** klasöründe. Bu hâlde iframe içinde ses ve oynatma sorunu giderildi; video H5P gibi YouTube düğmesiyle başlıyor.

## Geliştirme

Node.js 18+ gerekir.

```sh
npm install
npm run build        # dist/ klasörünü üretir (sunucu + web arayüzü)
npm test             # birim testleri (Vitest)
npm run test:e2e     # tarayıcı testleri (Playwright, sahte YouTube oynatıcısıyla)
npm run pack:mcpb    # Claude Desktop eklentisi: build/haluku.mcpb
npm start            # editörü Claude Desktop olmadan açar (http://localhost:5178)
```

- `.npmrc` içindeki `legacy-peer-deps=true`, npm'in vitest/vite eş bağımlılıklarını çözerken çökmesini önler.
- Tarayıcı testleri hazır kurulu bir Chromium ile çalıştırılacaksa yolu `PW_CHROMIUM` ortam değişkeniyle verin.
- `dist/` klasörü depoda tutulur. Böylece bilgisayarında derleme araçları olmayan biri de `baslat.bat` ile çalıştırabilir.

## Yapı

```
src/shared/   veri modeli (zod), YouTube bağlantı çözümleyici, zaman, soru zamanlama motoru, Claude istemi
src/server/   yerel sunucu: dosya deposu, HTTP API + web sayfaları, Claude için MCP araçları
src/web/      editör ve izleyici ekranı (Preact)
web/          HTML ve CSS
test/         birim testleri     e2e/  tarayıcı testleri
manifest.json Claude Desktop eklentisi (MCPB) tanımı
baslat.bat    Claude Desktop olmadan çalıştırma
```
