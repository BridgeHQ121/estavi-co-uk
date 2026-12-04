---
title: 'Farsça–İngilizce token ekonomisi: aynı cümle neden bazı dillerde daha pahalıya mal olur'
description: 'Bayt düzeyindeki tokenizer’ların Farsça, Arapça, Çince ve İngilizce metni nasıl böldüğü, aynı istemin neden iki üç kat token gerektirebildiği ve bunun LLM faturasına etkisi.'
dek: 'Bir model sözcük başına değil, token başına faturalandırılır. Bu rehber, tek bir müşteri destek istemini üç tokenizer ailesinden geçirir ve farkı sterlin ile dolara çevirir.'
---

Büyük dil modelleri hiçbir zaman harf ya da sözcük görmez. Onların gördüğü şey **token**'lardır: belki 100.000 ile 250.000 girdilik sabit bir sözlükten gelen tam sayı kimlikleri. Her istek token başına faturalandırılır, her bağlam penceresi token cinsinden ölçülür ve her gecikme bütçesi üretilen token sayısıyla birlikte büyür. Dolayısıyla aynı talimat İngilizcede 71, Farsçada 239 token tutuyorsa, Farsça ürün aynı anlam için üç kattan fazla öder ve aynı bağlam penceresine metnin üçte birinden azını sığdırır.

Bu rehber, farkın nereden geldiğini, on dil için ne kadar büyük olduğunu ve onu gerçekten hangi yöntemlerin azalttığını açıklar.

## Baytlardan token'lara

Modern tokenizer'lar **bayt çifti kodlaması** (BPE) ya da onun akrabası olan unigram SentencePiece modeliyle eğitilir. Eğitim ham UTF-8 baytlarıyla başlar ve en sık görülen komşu çifti tekrar tekrar yeni bir sözlük girdisinde birleştirir. Yeterince birleştirmeden sonra ` the` ya da ` refund` gibi yaygın İngilizce sözcükler tek bir girdi olur; seyrek diziler ise daha küçük parçalara ayrık kalır, en kötü durumda bayt başına bir girdi olur.

Bu tasarımdan iki sonuç doğrudan çıkar.

1. **Bayt, tabandır.** UTF-8 Latin harflerini 1 bayt, Farsça ve Arapça harfleri 2 bayt, Çince ya da Japonca karakterleri 3 bayt olarak saklar. Sözlüğün zayıf kapsadığı bir yazı sistemi bayt başına bir token'a doğru düşer; yani karakter sayısından daha fazla token tutabilir.
2. **Birleştirmeleri eğitim verisindeki sıklık belirler.** Çoğunlukla İngilizceyle eğitilmiş bir tokenizer uzun İngilizce birleştirmeler öğrenir, Farsçadan ise çok azını. GPT-4o, GPT-4.1 ve o3'ün kullandığı o200k ailesi gibi yeni sözlükler çok daha fazla çok dilli metinle eğitildi ve İngilizce dışı çok daha uzun parçalar öğrendi.

Herhangi bir birleştirme yapılmadan önce bir **ön belirteçleyici** (pre-tokenizer) metni, birleştirmelerin aşamayacağı bloklara keser: başında boşluğuyla bir sözcük, bir rakam dizisi, noktalama, boşluk. [Token ve Maliyet Karşılaştırıcısı](/tr/tools/token-cost/)'ndaki tahmin aracı aynı iki aşamayı izler; parçalarının sözcük sınırlarıyla örtüşmesi bu yüzdendir.

## Farsçayı özel kılan nedir

Farsça genişletilmiş bir Arap alfabesiyle yazılır, ama Arapça değildir ve birkaç özelliği İngilizce ağırlıklı sözlüklerde token'a mal olur.

- **Sıfır genişlikli birleştirmeyen karakter (ZWNJ, U+200C).** Doğru Farsça dizgi, bir sözcüğün parçalarını görünür bir boşluk olmadan ayırır: `می‌شود` ("olur"), `کتاب‌ها` ("kitaplar"). ZWNJ 3 baytlık bir karakterdir. cl100k gibi eski sözlükler bunun üzerinden hiç birleştirme öğrenmedi; bu yüzden tahmin aracı `می‌شود` sözcüğünü cl100k'de altı, o200k'de iki token olarak gösterir.
- **Arapçanın kullanmadığı harfler.** `پ`, `چ`, `ژ` ve `گ` Farsçada sık, Arapça ağırlıklı eğitim verisinde ise seyrektir; bu yüzden birleştirmeleri bozarlar. `پیچیدگی` ("karmaşıklık") cl100k profilinde yedi, o200k'de üç token'dır.
- **Üretken biçimbilim.** `می`, `ها`, `های` ve `ترین` gibi ön ve son ekler binlerce köke eklenir. Yalnızca yaygın sözcüklerin tam biçimlerini bilen bir sözlük, geri kalan her şeyi bölmek zorundadır.
- **İki rakam takımı.** Farsça metin sıklıkla Farsça rakamlar (`۱۲۰`) kullanır; bunlar 2'şer bayt tutar ve nadiren birleştirilir. İngilizce ise üçlü gruplara kadar birleştirilen ASCII rakamlar kullanır.

Bunların hiçbiri Farsçanın bir kusuru değildir. Tokenizer'ın neyle eğitildiğinin kaydıdır.

## Bir istem, on dil

Karşılaştırıcı, aynı kısa müşteri destek talimatını bu sitenin on dilinde de içerir. Aşağıdaki sayılar satıcıların kendi tokenizer'larından değil tahmin aracından gelir ve kabaca ±%10–15'lik bir sapma payıyla okunmalıdır.

| Dil | o200k token | İngilizceye göre | cl100k token | İngilizceye göre |
| --- | ---: | ---: | ---: | ---: |
| İngilizce | 71 | 1,00× | 71 | 1,00× |
| Çince (Basitleştirilmiş) | 78 | 1,10× | 121 | 1,70× |
| İspanyolca | 84 | 1,18× | 106 | 1,49× |
| Japonca | 88 | 1,24× | 165 | 2,32× |
| Portekizce | 89 | 1,25× | 107 | 1,51× |
| Arapça | 90 | 1,27× | 189 | 2,66× |
| Almanca | 91 | 1,28× | 108 | 1,52× |
| Türkçe | 94 | 1,32× | 129 | 1,82× |
| Fransızca | 97 | 1,37× | 116 | 1,63× |
| Farsça | 108 | 1,52× | 239 | 3,37× |

İki örüntü öne çıkıyor. Birincisi, tokenizer nesli dilden daha önemlidir: Farsçayı cl100k tarzı bir sözlükten o200k tarzı bir sözlüğe taşımak sayıyı yarıdan fazla azaltır. İkincisi, fark teknik metinde büyür. Karşılaştırıcının mimari şartname örneği o200k ile İngilizcede 100, Farsçada 180 token tutar; cl100k ile Farsçada 391'dir, yani İngilizcenin neredeyse dört katı. Çünkü teknik Farsça seyrek alıntı sözcükleri, Farsça rakamları ve çok sayıda ZWNJ'yi bir arada taşır.

## Token'dan paraya

Karşılaştırıcıdaki maliyet modeli bilerek sade bir aritmetiktir:

```text
istek başına girdi maliyeti = girdi token'ı × girdi fiyatı / 1.000.000
istek başına çıktı maliyeti = çıktı token'ı × çıktı fiyatı / 1.000.000
aylık maliyet               = istek başına maliyet × günlük istek × 365 / 12
```

İstem önbelleğiyle, girdi token'larının bir kısmı tam girdi oranı yerine daha düşük önbellek oranından faturalandırılır.

Yukarıdaki istemi günde 50.000 kez gönderen bir destek asistanını ele alın ve yalnızca girdi tarafına bakın.

- Milyon girdi token'ı başına 3 $ fiyatlı bir model ve cl100k tarzı bir tokenizer ile İngilizce günde yaklaşık 10,65 $, yani **ayda 324 $** tutar. Farsça günde yaklaşık 35,85 $, yani **ayda 1.090 $** tutar.
- Milyon girdi token'ı başına 2 $ fiyatlı bir model ve o200k tarzı bir tokenizer ile İngilizce yaklaşık **ayda 216 $**, Farsça yaklaşık **ayda 329 $** tutar.

Farkın büyük kısmını kapatan şey daha ucuz liste fiyatı değildir; daha iyi tokenizer'dır. Karşılaştırıcının her satıra tek bir sayı uygulamak yerine model ailesine göre token tahmin etmesi bu yüzdendir.

Çıktı token'ları genellikle girdi token'larından dört beş kat pahalıdır ve Farsça yanıt veren bir model yazdığı her şey için de token vergisini öder. Karşılaştırıcı, bu unutulmasın diye beklenen çıktı uzunluğunu ölçülen orana göre ölçekleyebilir.

## Gerçekten işe yarayan yöntemler

**Kendi metninizle ölçün.** Oranlar alana göre çok değişir. Hukuki Arapça, günlük konuşma Farsçası ve Çince yorumlu kod çok farklı davranır. Gerçek istemlerinizi karşılaştırıcıya yapıştırın, bütçe taahhüdünden önce satıcının kendi token sayma araçlarıyla doğrulayın.

**Sabit talimatları önbelleğe uygun tutun.** İsteklerde aynı kalan uzun bir sistem istemi, istem önbelleğinin ideal adayıdır. 2.000 token'lık bir istemde %90 önbellek isabet oranı, çoğu sağlayıcıda girdi maliyetini kabaca %80 düşürür.

**Tokenizer neslini bilinçli seçin.** Trafiğin çoğu Farsça ya da Arapçaysa, modelleri token başına maliyete değil anlam başına maliyete göre karşılaştırın.

**Normalleştirin, bozmayın.** Arapça `ي` ve `ك` ile Farsça `ی` ve `ک` karıştırmak, hiçbir yarar sağlamadan sözlüğü parçalar; bu yüzden Farsça biçimlere normalleştirin. Token kazanmak için ZWNJ'yi silmeyin: doğru yazımın parçasıdır ve kaldırılması sözcüklerin okunuşunu değiştirir. Sipariş numarası gibi yapılandırılmış alanlarda ASCII rakamlar makuldür.

**Talimatları kullanıcılara en iyi hizmet eden dilde yazın.** Sistem istemini İngilizce yazıp yanıtları Farsça istemek girdi token'larından tasarruf ettirir, ama çıktı vergisi kalır ve bazı modeller ana dilde verilen talimatlara daha sadık uyar. İkisini de deneyin.

## Bir tahminin sınırları

Karşılaştırıcı satıcıların sözlüklerini içermez. Paralel metinlerle kalibre edilmiş ve birim testleriyle sabitlenmiş, yaklaşık 600 satırlık TypeScript'ten oluşan şeffaf bir kural kümesi kullanır. Bu onu hızlı, gizli ve açıklanabilir kılar, ama yine de bir tahmindir. Anthropic güncel tokenizer'ını yayımlamaz; bu yüzden Claude satırları temkinli bir vekil olarak cl100k profilini kullanır. Sayıları dilleri ve modelleri karşılaştırmak için, faturalar için ise satıcının faturalama verilerini kullanın.

[Token ve Maliyet Karşılaştırıcısı](/tr/tools/token-cost/), bu rehberdeki her sayıyı kendi metninizle yeniden üretmenize olanak tanır.
