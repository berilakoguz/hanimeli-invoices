# Hanımeli Pizza

Android ve mobil tarayıcılar için stok, alış ve gelir takibi. Defter ve belge okuma çevrimdışı çalışır. Android sürümünde karekoddan PDF indirmek internet gerektirir.

## Sürüm 1.3 ile QR üzerinden ürün okuma

1. İşletme defterinde **Ayarlar → Fatura arşivi** bölümünü aç. Android'de **PDF klasörünü bağla** ile faturaları kaydettiğin klasörü seç. WhatsApp Documents görünüyorsa onu da seçebilirsin. Uygulama yalnızca seçilen klasörün içindeki PDF'leri arar. Alt klasörler ve WhatsApp sohbetleri taranmaz. İzni kaldırmak için **Bağlantıyı kaldır** düğmesini kullan.
2. Klasör seçilemiyorsa **PDF’leri ekle** ile istediğin belgeleri topluca seç. WhatsApp'tan tek bir PDF'yi Hanımeli Pizza ile paylaşınca doğrudan ürünlerini görebilirsin. İleride QR ile tekrar bulmak istersen **PDF’yi arşive ekle** düğmesine dokun. Elle eklenen PDF kopyaları bu cihazda tutulur ve defter yedeğine girmez. **Arşivi boşalt** orijinal dosyaları ve defter kayıtlarını korur.
3. **Fatura tara → QR çek** ile kâğıttaki karekodu okut. Uygulama önce arşivi ardından bağlı klasörü kontrol eder. Fatura numarası, tarih, toplam ve QR'da varsa elektronik belge kimliği (ETTN) eşleşmelidir. Ürünler PDF'den okunur. Otomatik arama ve arşiv için şifresiz TL faturalarında dosya sınırı 20 MB ve 30 sayfadır.
4. QR doğrudan herkese açık bir HTTPS PDF adresi içeriyorsa, Android uygulaması site adını gösterir. Adresi tanıyorsan indirmeyi onayla. Uygulama QR bağlantısını o siteye gönderir. Belge fotoğrafını veya arşivini yüklemez. Giriş, doğrulama ekranı veya başka bir siteye yönlendirme gerektiren sayfalarda PDF'yi kendin indirip **PDF seç** ile aç.
5. PDF adresi veya eşleşen bir dosya yoksa yalnızca QR'dan ürünler çıkarılamaz. **Ürünleri yakından çek** ile ürün tablosunu ekle. Bu uygulama bir GİB veya özel entegratör hesabına bağlanmaz.
6. Ürünleri, miktarları ve tutarı kontrol ettikten sonra kaydet. Arşive ekleme, indirme ve tarama tek başına alış veya stok hareketi oluşturmaz.

Denemek için telefondaki PDF'yi arşive ekle. Aynı faturayı bilgisayarda açıp ekrandaki QR'ı telefonla okut. Önceden tamamlanmış bir faturayı ikinci kez kaydetme.

## Kullanım

İlk açılışta örnek defter görünür. Telefon ekranında üstteki **Örnek veriler** düğmesinden **İşletmeme geç** seçeneğine dokun. İki defter ayrı saklanır.

- **Fatura tara** ile fotoğraf çek, galeriden seç veya **PDF seç** ile e-arşiv belgesini yükle. PDF metni ve fotoğraftaki ürün tablosu cihazda okunur. Çok sayfalı PDF'lerde ilk sayfanın görseli arşivlenir. Okunan ürünleri, miktarları ve fatura tutarını belgeyle karşılaştır.
- **QR çek** ile yalnızca e-arşiv veya e-fatura karekodunu çekebilirsin. Tam belge yüklediğinde uygulama QR kodunu da arar. Desteklenen TL cinsindeki GİB kodları fatura no, tarih, KDV ve ödenecek tutarı sağlar. Ürünler belgenin metninden gelir. QR okuma işlemi belgeyi GİB üzerinden doğrulamaz.
- Kâğıt faturada ürünler küçük kaldıysa **Ürünleri yakından çek** ile ürün adı, miktar ve tutar sütunlarının tamamını aynı fotoğrafa sığdır. Bu işlem ürün satırlarını yeniden okur ve belge bilgilerini korur. Arşivde ilk çekim saklanır.
- Android'de WhatsApp veya dosya yöneticisinden tek bir PDF ya da fotoğrafı **Paylaş → Hanımeli Pizza** ile aktar. Uygulama belgeyi açar ve tarar. Kayıt için bilgileri kontrol edip onayla. Daha önce yalnızca tutarını kaydettiğin faturanın elektronik belge kimliği, numarası, tarihi ve toplamı eşleşirse **Mevcut alışa ürünleri ekle** ile tek kaydı tamamla.
- **Yalnızca alış tutarını kaydet** seçeneği, ürün bilgisi eksik olan bir belgeyi giderlere ekler. Daha sonra İşlemler bölümünde aynı kaydı düzenle, kutunun işaretini kaldır ve ürünleri gir. Aynı belgeyi tekrar kaydetme. Tek oranlı QR vergisi mal bedeliyle toplandığında ödenecek tutarla tam eşleşirse uygulama KDV'yi satırlara orantılı ekler.
- **Stok ekle** ile açılış sayımını gir. Bir alışı ayrıca gider olarak kaydetmek için ilgili kutuyu işaretle. Ürünler ad ve birim çiftine göre eşleşir. Aynı üründe birimi tutarlı kullan. Örneğin gram ile kilogram ayrı takip edilir.
- **Stok** ekranında ürüne dokunarak alt sınırı değiştir, kullanım veya fire kaydı yap. Maliyet, her girişten sonra ağırlıklı ortalamayla hesaplanır.
- **Z raporu** ile günlük satış toplamını al. Z raporuna dahil satışları aynı gün tekrar gelir olarak girme. **Gelir ekle** ile ayrı satışları kaydet. Z raporunda reçete bilgisi olmadığı için tüketimi stok çıkışıyla kaydet.
- **İşlemler** bölümünde tarih aralığını seçip belgeyi görüntüle, düzelt veya sil. Stok hareketleri düzenlemelerden sonra tekrar hesaplanır. Herhangi bir günde stoğu negatife düşüren işlem reddedilir.
- **Raporlar** ekranında seçili dönemi CSV olarak indir. Gelirden tüm ürün alışları ve diğer giderler çıkarılır. Kalan stokun alış tutarı da düşüldüğünden bu fark net kârı göstermez.
- **Ayarlar** üzerinden belge fotoğrafları dahil JSON yedeği al. Geri yükleme, seçili defteri yedekle değiştirir. Veriler cihazda ve uygulama içinde tutulur. Tarayıcı ile Android uygulaması arasında aktarım için yedek alıp diğerinde yükle. Uygulamayı veya site verilerini silmeden önce yedek al.

## Geliştirme ve doğrulama

Node.js 24 ile proje klasöründe `npm ci`, ardından `npm run dev` çalıştır. `npm test` ayrıştırma ve stok testlerini çalıştırır. `npm run build` web sürümünü dist klasöründe üretir. `npm run preview -- --host 127.0.0.1 --port 4173` ile bilgisayarda aç. Web uygulamasının önbelleği ilk çevrimiçi yüklemede localhost veya HTTPS üzerinde kurulur.

Android paketini oluşturmak için JAVA_HOME değişkenini JDK dizinine ayarla. Android SDK 35 platformu ve Build Tools 35 ile web derlemesinden sonra şu komutu çalıştır.

```text
node android/build.mjs <build-tools-dizini> <android.jar-yolu> <özel-derleme-dizini> <çıktı.apk>
```

Derleme betiği imza anahtarını ve parolasını özel derleme dizininde oluşturur. Aynı uygulamayı güncellemek için bu özel dizini koru ve aynı imzayı kullan. Anahtarları kaynak koduyla paylaşma.
