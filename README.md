# balpydigital.com

Balpy Kitaplık (ana sayfa) ve kullanım rehberi. GitHub Pages bu deponun `main`
dalını olduğu gibi yayınlar; sunucuda derleme yoktur.

## Adresler

Uygulama şu adreslere bağlanır; değiştirilmez:

| Adres | Kullanan |
| --- | --- |
| `/` | Kitaplık; Ayarlar → Balpy web sitesi |
| `/kutuphane/katalog.json` | Kitaplık sayfası ve uygulamanın Hazır koleksiyonlar ekranı |
| `/rehber/#ai` | Ai ayarları → Web sitemizden oku (`/rehber/ai/` sayfasına yönlenir) |
| `/gizlilik-politikasi/` | Ayarlar, Play Console |
| `/hesap-silme/` | Ayarlar, Play Console |
| `/sifre-yenile/` | Supabase şifre sıfırlama yönlendirmesi |

`/rehber/#konu` biçimindeki eski adresler tarayıcıda `/rehber/konu/` sayfasına
yönlenir. Adı değişen sayfalar `_kaynak/rehber.json` içindeki `redirects`
listesinde tutulur (ör. `genel` → `hedefler`).

## Yapı

```
_kaynak/rehber.json          gruplar, sayfa sırası, başlık, özet, simge, arama sözcükleri
_kaynak/rehber/<adres>.html  rehber sayfalarının içeriği (HTML parçası)
_kaynak/sayfalar/*.html      404, gizlilik ve hesap silme
tool/build.mjs               derleme aracı (bağımlılık yok, Node 20+)
site.css, site.js            bütün sayfaların ortak stili ve davranışı
index.html, kitaplik.css,
kitaplik.js                  Kitaplık; elle yazılmış, derleme aracı dokunmaz
kutuphane/katalog.json       koleksiyon kataloğu (site ve uygulama ortak)
kutuphane/dosyalar/*.balpy   koleksiyon dosyaları
sifre-yenile/                elle yazılmış; derleme aracı dokunmaz
```

Alt çizgiyle başlayan klasörleri GitHub Pages yayınlamaz. `rehber/`,
`404.html`, `gizlilik-politikasi/`, `hesap-silme/` ve
`sitemap.xml` üretilir; elle değiştirilmez.

## Kitaplık

Balpy ana deposunda `assets/library_preview/katalog.json` ve yanındaki ders dosyaları kaynaktır. Site klasöründe `npm run kitaplik` kaynak paketleri eşitler. `npm run kitaplik:kontrol` yalnız farkları ve dosya sınırlarını denetler. `npm run build` önce eşitlemeyi çalıştırır. Site tek başına indirildiyse bu son komut mevcut yerel paketleri doğrular. GitHub Pages derleme çalıştırmadığı için katalog ve dosyalar birlikte gönderilir.

Eski sürüm dosyaları saklanır. İçerik değiştirilirken uygulama kataloğundaki sürümü yükselt ve dosya yolu, bayt boyutu, örnek ve SHA-256 değerini güncelle. Aynı sürümün üzerine yazılmaz. Yayındaki satırlar uygulama kataloğundan gelir. Web önizlemeleri ve sınav bilgisi korunur. Yeni sınav eklenirse önce webdeki exams listesine tanımla. Katalog en fazla 1 MiB, tek paket en fazla 5 MiB olabilir.

Balpy kökünde `fvm dart tool/kitaplik.dart paket-kontrol` ve `fvm dart tool/kitaplik.dart kontrol scratch/balpydigital_web_guide` çalıştır. Bu işlemler internete gönderim yapmaz ve öğrencilerin kurduğu kopyaları değiştirmez.

Koleksiyon bağlantısı `/#k/<id>` biçimindedir. Derslerde `code` alanı bulunmaz.
Bağımsız alıştırma setinde `code`, setin kendi `id` değerinin büyük harfli
biçimidir. `family` alanını boş bırak veya setin kendi kimliğini kullan.
Sınav ve ders bilgileri süzme içindir. Arama sonuçlarında kodlu set varsa
ayrı **Alıştırmalar** bölümünde görünür. Soru sayısı sabit değildir.
Örnek kart ve soru tarayıcıda denenebilir. Çizim gerektiren sorularda aynı paketten metinle çözülebilen bir örnek seçilir. Sonuçlar kaydedilmez.

Uygulama varsayılan olarak gömülü kopyayı okur. Canlı katalog için `--dart-define=BALPY_LIBRARY_LIVE=true`, release kipinde ayrıca `--dart-define=BALPY_LIBRARY=true` gerekir. Uyumlu sürüm dağıtılıp
telefonda doğrulanınca katalogdaki `appLinksEnabled` açılır. O zamana
kadar alıştırma setleri için Kitaplık aramasına yapıştırılacak kod gösterilir. Bağlantı yalnız koleksiyon kodunu taşır
(`com.balpy.app://open?v=1&kind=library&id=<id>`).
Dosyadan elle aktarma her seferinde ayrı kopya oluşturur.

## İçerik yazmak

Parçalarda düz HTML kullanılır. Ek kısa yazımlar:

- `{{i:ad}}` simge ekler. Simgeler `tool/build.mjs` içindeki `icons`
  listesindedir; sayfaya yalnız kullanılanlar gömülür.
- `{{yol:Profil > Ayarlar > Bildirimler}}` uygulamadaki ekran yolunu gösterir.
- `<div class="callout tip" title="İpucu">…</div>` başlıklı kutu. Türler:
  `note` (varsayılan), `tip`, `warn`, `ai`, `danger`.
- `<ol class="steps">` numaralı adım kartları; `<dl class="defs">` iki sütunlu
  tablonun telefonda alt alta düşen karşılığı.

`h2` ve `h3` başlıkları kimliğini metinden alır. Dışarıdan bağlantı verilen
bir başlığa `id` yazılırsa başlık metni değişse de bağlantı kırılmaz.

Derleme; bilinmeyen sayfa ya da bölüm bağlantısını, aynı kimliği taşıyan iki
başlığı, bilinmeyen simgeyi ve çözülemeyen kısa yazımı hata olarak durdurur.

```sh
npm run build
```

## Yazım ilkeleri

- Metin uygulamanın bugünkü davranışını anlatır. Yayında olmayan özellikler
  (satranç, geliştirici seçenekleri) yazılmaz.
- Arayüz adları uygulamadaki gibi yazılır; kullanıcıya görünen metinde “AI”
  değil “Ai” kullanılır.
- Not, kart ve soru ayrımı korunur: not anlatım, kart kısa hatırlama, soru
  uygulamadır.
- Gizlilik ve hesap silme metinleri yasal metindir; uygulamadaki veri işleme
  değişmeden değiştirilmez.

## Tema

Varsayılan koyu temadır. Açık tema sistem tercihinden ya da üst çubuktaki
düğmeden gelir; seçim tarayıcıda `balpy-tema` anahtarıyla saklanır. Şifre
yenileme sayfası her zaman koyu kalır.

## Yerel önizleme

```sh
python -m http.server 8765 --bind 127.0.0.1
```

`http://127.0.0.1:8765/` adresini aç.

## Yayın notları

Uygulama Google Play'de herkese açılınca ana sayfadaki “Yakında Google Play'de”
etiketini ve SSS'deki indirme cevabını mağaza bağlantısıyla değiştir.
