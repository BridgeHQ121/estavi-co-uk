---
title: 'Görselleştirilmiş geri yayılım: zincir kuralı, düğüm düğüm'
description: 'Ters mod otomatik türev almanın sayısal bir örneği: hesaplama grafiği olarak tek bir nöron, her yerel türev, bir gradyan adımı ve aynı fikrin bir ağı nasıl eğittiği.'
dek: 'Geri yayılım, zincir kuralının dikkatli bir sırayla uygulanmasıdır. Bu rehber tek bir nöronun her gradyanını elle hesaplar, sonra aynı birkaç satır kodun neden her ağı eğitebildiğini gösterir.'
---

Her modern sinir ağı aynı şekilde öğrenir. Ne kadar yanıldığını ölçen bir sayı hesaplar: **kayıp**. Ardından her parametreye sorar: "Seni biraz kıpırdatsam kayıp ne kadar değişir?" Bu nicelik **gradyandır**. Gradyan inişi her parametreyi gradyanının tersi yönünde küçük bir adım hareket ettirir ve bunu tekrarlar.

Geri yayılım, bu gradyanların hepsini birden hesaplamanın verimli bir yoludur. Özel bir öğrenme kuralı değildir; analizdeki zincir kuralının bir grafiğe ters sırayla uygulanmasıdır. [Sinir Ağı Autograd Laboratuvarı](/tr/tools/neural-autograd/) her adımı canlı gösterir. Bu rehber aynı hesabı kâğıt üzerinde yapar.

## Grafik olarak bir nöron

İki girdisi, iki ağırlığı ve bir sapması (bias) olan, ardından `tanh` aktivasyonu gelen tek bir nöron alın. Eğitilebilir kılmak için çıktısını, kare hata ile bir hedef `y*` ile karşılaştırın.

```text
n    = x1·w1 + x2·w2 + b
o    = tanh(n)
kayıp = (o − y*)²
```

**Hesaplama grafiği** olarak yazıldığında her ara sonuç bir düğüm olur: `x1·w1`, `x2·w2`, toplamları, `n`, `o`, `o − y*` farkı ve son olarak kayıp. Her düğüm kendisini hangi düğümlerin ürettiğini ve hangi işlem olduğunu hatırlar. Geri yayılımın ihtiyaç duyduğu tüm bilgi budur.

## İleri geçiş

Laboratuvarla aynı başlangıç değerlerini kullanın: `x1 = 2`, `x2 = 0`, `w1 = −3`, `w2 = 1`, `b = 6,8814` ve hedef `y* = 1`.

| Düğüm | İfade | Değer |
| --- | --- | ---: |
| `x1·w1` | 2 × −3 | −6,0000 |
| `x2·w2` | 0 × 1 | 0,0000 |
| `n` | −6 + 0 + 6,8814 | 0,8814 |
| `o` | tanh(0,8814) | 0,7071 |
| `o − y*` | 0,7071 − 1 | −0,2929 |
| `loss` | (−0,2929)² | 0,0858 |

İleri geçiş, girdilerden çıktıya doğru olağan bir değerlendirmedir.

## Yerel türevler

Geri yayılım her işlem için küçük bir bilgiye ihtiyaç duyar: diğerleri sabitken her girdi değiştiğinde çıktısının nasıl değiştiği. Bu **yerel türevler** küçüktür ve hiç değişmez.

| İşlem | Çıktı | Her girdiye göre yerel türev |
| --- | --- | --- |
| toplama | a + b | 1 ve 1 |
| çarpma | a · b | b ve a |
| kuvvet | aᵏ | k · aᵏ⁻¹ |
| tanh | tanh(a) | 1 − tanh(a)² |
| sigmoid | σ(a) | σ(a) · (1 − σ(a)) |
| ReLU | max(0, a) | a > 0 ise 1, değilse 0 |

**Zincir kuralı** der ki: kaybın bir düğüme göre gradyanı, yukarıdan gelen gradyan ile yerel türevin çarpımına eşittir. Bir düğümden kayba birden fazla yol çıkıyorsa katkılar toplanır.

## Geri geçiş

En üstten başlayın. Kaybın kendisine göre gradyanı 1'dir. Sonra grafiği ters sırayla dolaşın.

1. **Kare.** `kayıp = d²` ve `d = o − y*`; dolayısıyla `∂loss/∂d = 2d = 2 × −0,2929 = −0,5858`.
2. **Çıkarma.** `d = o − y*`, yerel türev 1; dolayısıyla `∂loss/∂o = −0,5858`.
3. **tanh.** Yerel türev `1 − o² = 1 − 0,5 = 0,5`; dolayısıyla `∂loss/∂n = −0,5858 × 0,5 = −0,2929`.
4. **Toplam.** Toplama gradyanı değiştirmeden geçirir: `∂loss/∂b = −0,2929` ve iki çarpım da −0,2929 alır.
5. **Çarpımlar.** `x1·w1` için `w1`'e göre yerel türev `x1`'dir; dolayısıyla `∂loss/∂w1 = 2 × −0,2929 = −0,5858`. `x1`'e göre `w1`'dir; dolayısıyla `∂loss/∂x1 = −3 × −0,2929 = 0,8787`.
6. **İkinci girdi.** `∂loss/∂w2 = x2 × −0,2929 = 0`. `x2` sıfır olduğu için `w2`'nin şu anda kayıp üzerinde etkisi yoktur ve gradyanı tam olarak bunu söyler.

Her gradyan tek bir çarpmaya mal oldu. Bütün hile bu.

## Bir gradyan adımı

Gradyan inişi her parametreyi `p ← p − η · ∂loss/∂p` ile günceller; burada `η` öğrenme oranıdır. `η = 0,1` ile:

```text
w1 ← −3,0000 − 0,1 × (−0,5858) = −2,9414
b  ←  6,8814 − 0,1 × (−0,2929) =  6,9107
w2 ←  1,0000 − 0,1 × 0         =  1,0000
```

İleri geçişi yeniden çalıştırın; kayıp 0,0858'den 0,0515'e düşer. Laboratuvarda **1 gradyan adımı** düğmesine basarsanız tam olarak bu sayıları görürsünüz.

## Ters sıra neden verimli

Bir ağın milyonlarca parametresi olabilir ama yalnızca tek bir kaybı vardır. Ters mod türev alma, bu tek çıktının her girdiye göre gradyanını tek bir geri taramada, bir ileri geçişe yakın bir maliyetle hesaplar. İleri mod türev alma ise parametre başına bir tarama gerektirir. Bu asimetri, ters modun geri yayılım adıyla sinir ağları için varsayılan olmasının nedenidir.

Grafiği güvenle dolaşmak için motor önce düğümleri **topolojik olarak** sıralar; böylece her düğüm, kendisine bağlı tüm düğümlerden sonra işlenir. Laboratuvarın motoru bunu özyinelemeli değil yinelemeli yapar; bu sayede çağrı yığınını taşırmadan on binlerce düğümlü grafikleri işleyebilir.

## Herkesin bir kez yazdığı hata

Bir değer iki kez kullanılırsa, örneğin `a · a`, `a`'ya geri dönen iki ayrı yol vardır ve gradyanı iki katkının **toplamı** olmalıdır. Gradyanları `+=` ile biriktirmek yerine `=` ile atayan bir motor bunu sessizce yanlış yapar. Bu projedeki birim testleri tam olarak bu durumu içerir. Gradyanlar biriktiği için, her yeni geri geçişten önce sıfırlanmaları da gerekir.

## Tek nörondan ağa

Çok katmanlı algılayıcı (MLP), katmanlar halinde dizilmiş çok sayıda nörondur ve grafiği sadece daha büyüktür. Aynı motor, yeni hiçbir kural olmadan, laboratuvarın 2B oyun alanındaki ağları eğitir.

- **XOR** tek bir düz çizgiyle ayrılamaz; bu yüzden gizli katmanı olmayan bir ağ onu öğrenemez. Küçük bir gizli katmanla ağ, karar sınırını birkaç yüz adım içinde doğru biçime eğer.
- **tanh ve ReLU.** ReLU ucuzdur ve pozitif girdilerde doymaz, ama girdisi hep negatif olan bir ReLU birimi sıfır gradyan alır ve öğrenmeyi bırakır. tanh çok küçük ağlarda daha pürüzsüzdür.
- **Öğrenme oranı.** Çok küçükse kayıp sürünerek düşer; çok büyükse salınır ya da ıraksar. Eğitim sırasında kaydırıcıyı oynatın; kayıp grafiği her iki başarısızlık biçimini de gösterir.

Ağ diyagramı her ağırlığı, kalınlığı büyüklüğünü, rengi işaretini gösteren bir çizgi olarak çizer; böylece kayıp düşerken yapının oluşmasını izleyebilirsiniz.

## Gradyanları kontrol etmek

Analitik gradyanlar ince biçimlerde yanlış olabilir; bu yüzden motor kendini **merkezi sonlu farklarla** kontrol eder:

```text
∂f/∂x ≈ (f(x + h) − f(x − h)) / 2h,   h = 0.000001 ile
```

Yaklaşım hatası `h²` ile küçülür; bu yüzden hemen her hatayı yakalayacak kadar doğrudur. Laboratuvar analitik ve sayısal gradyanlar arasındaki en büyük farkı canlı gösterir; birim testleri her işlem, her aktivasyon ve sekizer nöronluk iki gizli katmana kadar ağlar için 1e−5 içinde uyum ister.

## Kaynak

Motor, Andrej Karpathy'nin MIT lisansıyla yayımlanan micrograd tasarımını izler: skaler bir `Value` sınıfı, işlem başına bir kapanış (closure) ve topolojik sıralama. Bu sürüm TypeScript ile yazılmıştır; sigmoid ve ReLU, yinelemeli sıralama, tohumlu bir rastgele sayı üreteci ve sonlu fark testleri ekler.

[Sinir Ağı Autograd Laboratuvarı](/tr/tools/neural-autograd/)'nı açın ve adım düğmesine birkaç kez basın. Gradyanların değiştiğini izlemek, zincir kuralını apaçık hissetmenin en hızlı yoludur.
