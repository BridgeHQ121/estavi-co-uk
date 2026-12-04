---
title: 'Merkle ağaçları ve doğrulanabilir kayıtlar: bir kaydın varlığını bir avuç özetle kanıtlamak'
description: 'Merkle ağaçları yalnızca eklemeli bir günlüğü nasıl doğrulanabilir kılar: SHA-256, dahil olma kanıtları, RFC 6962 alan ayrımı, tek düğüm tuzağı ve şeffaflık günlükleri.'
dek: 'Merkle kökü, bütün bir günlüğün 32 baytlık parmak izidir. Bu rehber, geri kalanını indirmeden ya da açığa çıkarmadan tek bir kaydın günlüğün içinde olduğunun nasıl kanıtlanacağını gösterir.'
---

Bir şirketin her yönetici eylemini içeren bir denetim günlüğü tuttuğunu, herkese açık bir kayıt defterinin imzaladığı her yazılım sürümünü listelediğini ya da bir sertifika otoritesinin verdiği her TLS sertifikasını kaydettiğini düşünün. Dışarıdakilerin böyle bir günlükten iki güvenceye ihtiyacı vardır: belirli bir kaydın gerçekten içinde olduğu ve kimsenin geçmişi sessizce yeniden yazmadığı. Herkese günlüğün tamamını göndermek pratik değildir. **Merkle ağacı** her iki sorunu da en fazla birkaç kilobayt özetle çözer.

[Merkle Kanıt Doğrulayıcısı](/tr/tools/merkle-verifier/) tarayıcınızda gerçek ağaçlar kurar. Bu rehber, onun ne yaptığını açıklar.

## Parmak izi olarak özetler

**SHA-256** gibi bir kriptografik özet fonksiyonu, herhangi bir girdiyi sabit 32 baytlık bir çıktıya eşler. Burada üç özellik önemlidir.

- **Belirlenimci.** Aynı girdi her zaman aynı özeti verir.
- **Çığ etkisi.** Girdinin tek bir bitini değiştirmek çıktı bitlerinin yaklaşık yarısını değiştirir.
- **Çakışmaya dirençli.** Aynı SHA-256 özetine sahip iki farklı girdi bulmanın yolunu kimse bilmiyor.

Bir arada bu özellikler, özetin bir parmak izi gibi işlemesi anlamına gelir: iki özet eşleşiyorsa girdiler de eşleşir.

## Ağacı kurmak

Yaprakları elde etmek için her kaydı özetleyin. Sonra yaprakları soldan sağa eşleştirin ve bir üst düzeyi elde etmek için her çifti özetleyin. Tek bir özet kalana kadar tekrarlayın: **Merkle kökü**.

```text
                 kök = H(H01 ‖ H23)
                /                    \
        H01 = H(L0 ‖ L1)       H23 = H(L2 ‖ L3)
          /        \             /        \
       L0 = H(r0) L1 = H(r1)  L2 = H(r2) L3 = H(r3)
```

Burada `‖` birleştirme (art arda ekleme) anlamına gelir. Kök, her kaydın her baytına ve sıralarına bağlıdır. Kökü yayımlarsanız ya da imzalarsanız, tüm günlüğü 32 baytla taahhüt etmiş olursunuz.

## Dahil olma kanıtları

`r2` kaydının günlükte olduğunu kanıtlamak için diğer kayıtlara ihtiyacınız yoktur. Yalnızca `r2`'den köke giden yol boyunca **kardeşler** gerekir: önce `L3`, sonra `H01`. Doğrulayıcı şunu yeniden hesaplar:

```text
L2   = H(r2)
H23  = H(L2 ‖ L3)     kardeş sağda
kök  = H(H01 ‖ H23)   kardeş solda
```

Sonuç yayımlanan köke eşitse `r2` günlükte o konumdadır. Kanıt, günlük boyutunun logaritmasıyla büyür: bir milyon girdili bir günlükte herhangi bir girdiyi kanıtlamak için yalnızca 20 kardeş özet, yani 640 bayt yeter.

Her kardeş bulunduğu tarafla etiketlenmelidir, çünkü `H(a ‖ b)` ile `H(b ‖ a)` farklıdır. Dikkatli bir doğrulayıcı ayrıca taraf dizisinin iddia edilen yaprak dizini ve ağaç boyutuyla uyuştuğunu denetler. Aksi halde bir konum için geçerli bir kanıt başka bir konum için sunulabilir. Araçtaki doğrulayıcı bu denetimi yapar ve konum uyuşmazlığını yanlış kökten ayrı raporlar.

## Alan ayrımı: yapraklar düğüm değildir

Yukarıdaki saf ağacın ince bir zayıflığı vardır. Bir iç düğüm, 64 baytın, yani iki çocuk özetinin özetidir. Biri aynı 64 baytı bir *kayıt* olarak gönderirse, yaprak özeti iç düğümün özetine eşit olur ve sahte bir kanıt bir iç düğümü yaprakmış gibi sunabilir. Bu, SHA-256'ya değil ağaç yapısına yönelik bir **ikinci ön görüntü** (second-preimage) saldırısıdır.

Certificate Transparency'nin arkasındaki şartname olan **RFC 6962** bunu bir baytlık bir önekle giderir:

```text
yaprak özeti = SHA-256(0x00 ‖ kayıt)
iç düğüm     = SHA-256(0x01 ‖ sol ‖ sağ)
```

Girdileri farklı baytlarla başladığı için bir yaprak artık hiçbir zaman bir iç düğümle çakışamaz. Araç, her özetin nasıl değiştiğini görmeniz için alan ayrımını kapatmanıza izin verir; ama üretim günlükleri onu her zaman açık tutmalıdır.

## Tek düğüm tuzağı

Bir düzeyde düğüm sayısı tek olduğunda ne olur? Eskiden yaygın bir yanıt, son düğümü **çoğaltıp** kendisiyle özetlemekti. Bu gerçek bir sorun yaratır: `[a, b, c]` ve `[a, b, c, c]` listeleri tıpatıp aynı kökü üretir; yani iki farklı günlük tek bir taahhüdü paylaşır. 2012'de bilinen bir güvenlik açığı olan CVE-2012-2459, yaygın olarak dağıtılmış bir sistemdeki tam olarak bu belirsizlikten kaynaklandı.

RFC 6962 bundan, listeyi uzunluğundan küçük en büyük ikinin kuvvetinde bölerek kaçınır; bu, tek kalan son düğümü değiştirmeden bir üst düzeye **taşımaya** denktir. Araç iki kuralı yan yana sunar. Üç yaprakla çoğaltma kuralını seçin, sonra üçüncüyle aynı bir dördüncü yaprak ekleyin: kök değişmez. Yukarı taşıma kuralıyla değişir.

## Kurcalamayı tespit etmek

Her iç özet çocuklarına bağlı olduğundan, bir kaydı değiştirmek tam olarak tek bir yolu değiştirir: yaprağı, her atasını ve kökü. Geri kalan her şey aynı kalır. Aracın kurcalama laboratuvarında bir başlangıcı mühürleyin, bir yaprağı düzenleyin; değişen yol köke kadar kırmızıya döner, dokunulmamış alt ağaçlar yeşil kalır. 16 yaprakla tek bir düzenleme 31 özetten 5'ini değiştirir.

Kökün tek başına kurcalamayı tespit etmeye yetmesinin nedeni de budur. Dünün imzalı köküne sahip olan herkes, yeniden yazılmış bir günlüğün artık onunla eşleşmediğini söyleyebilir.

## Merkle ağaçları nerede kullanılır

- **Certificate Transparency.** Sertifika otoriteleri her sertifikayı RFC 6962 ve halefi RFC 9162 ile tanımlanan herkese açık, yalnızca eklemeli günlüklere gönderir. Tarayıcılar bir sertifikanın günlüğe kaydedildiğine dair kanıt ister; izleyiciler de günlüklerde kimsenin istemediği sertifikaları gözler.
- **Yazılım tedarik zinciri şeffaflığı.** İmzalama hizmetleri her imzayı herkese açık bir şeffaflık günlüğüne kaydeder; böylece ele geçirilmiş bir imzalama anahtarı ya da kötü amaçlı bir sürüm kalıcı, doğrulanabilir bir iz bırakır.
- **Kurcalamayı belli eden denetim günlükleri.** İç sistemler yönetici eylemlerini bir Merkle günlüğüne ekler ve kökü düzenli olarak yayımlar ya da arşivler. Bir denetçi daha sonra bir kaydın belirli bir zamanda var olduğunu kanıtlayabilir.
- **Dağıtık veritabanlarında entropi giderme.** Kopyalar anahtar aralıklarının Merkle ağaçlarını karşılaştırır ve her satır yerine yalnızca özetleri farklı olan alt ağaçları değiş tokuş eder.
- **Sürüm denetimi.** Git, aynı fikrin yakın akrabası olan, özetlerden oluşan içerik adresli ağaçlar saklar.

## Bir kökün kanıtlamadığı şey

Bir Merkle kanıtı, bir kaydın bir kökle tanımlanan günlükte olduğunu gösterir. Kökün herkesin gördüğü kök olduğunu göstermez. Gerçek şeffaflık sistemleri bu yüzden köklerini imzalar, geniş çapta yayımlar ve her yeni kökün bir öncekini yeniden yazmadan genişlettiğini göstermek için **tutarlılık kanıtları** kullanır. Doğrulayıcılar ayrıca kökleri birbirleriyle paylaşır; böylece bir günlük farklı kişilere farklı geçmişler gösteremez.

Kodlama da önemlidir. Her kaydın kesin, kanonik bir bayt temsilini özetleyin; çünkü aynı verinin iki farklı serileştirmesi farklı yapraklar üretir.

## Deneyin

[Merkle Kanıt Doğrulayıcısı](/tr/tools/merkle-verifier/)'nı açın, sertifika şeffaflığı hazır ayarını yükleyin, bir yaprak seçin ve kanıtını bağımsız doğrulayıcıya gönderin. Sonra kanıtın bir karakterini değiştirin ve doğrulayıcının onu reddedişini izleyin.
