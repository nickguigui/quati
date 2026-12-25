import type { SVGProps } from 'react'
import { raboDoLogo } from './rabo'

const RABO = raboDoLogo({ curva: [[37, 43], [58, 104], [142, 84], [216, 74]], grosso: 17, fino: 8, quantos: 13 })

/** "uati" em Onest, já em curvas: o desenho não muda com o tamanho do texto do sistema. */
const UATI =
  'M86.9 64.6Q77.3 64.6 72.1 59.7Q66.9 54.7 66.9 44.7V20.3H78.5V43.9Q78.5 46.9 79.4 49.2Q80.2 51.5 82.1 52.8Q83.9 54.1 86.9 54.1Q90.1 54.1 91.9 52.7Q93.6 51.3 94.3 49Q94.9 46.6 94.9 43.9V20.3H106.6V44.7Q106.6 55.1 101.3 59.9Q96.1 64.6 86.9 64.6Z' +
  'M125.7 64.6Q122.6 64.6 119.9 63.8Q117.1 63 115 61.3Q112.9 59.7 111.6 57.2Q110.3 54.8 110.3 51.4Q110.3 47 112.2 44.2Q114 41.5 117.1 40.1Q120.1 38.7 124.1 38.2Q128.1 37.8 132.4 37.8H138.8Q138.8 35.3 137.9 33.5Q137 31.6 135.3 30.6Q133.5 29.5 130.8 29.5Q129 29.5 127.5 30Q125.9 30.4 124.9 31.3Q123.8 32.1 123.4 33.5H111.7Q112.2 29.8 114 27.2Q115.8 24.6 118.5 22.9Q121.2 21.3 124.5 20.5Q127.7 19.6 131.2 19.6Q137.6 19.6 141.7 22.1Q145.8 24.5 147.8 29.2Q149.8 33.8 149.8 40.5V64H139.4L139.2 58.4Q137.2 61.3 134.6 62.6Q131.9 63.9 129.5 64.3Q127.1 64.6 125.7 64.6ZM128.3 55.4Q131.2 55.4 133.6 54.2Q136 53.1 137.4 51.1Q138.8 49.1 138.8 46.6V45.5H129.1Q127.9 45.5 126.6 45.7Q125.3 45.9 124.2 46.4Q123.2 46.9 122.5 47.8Q121.9 48.8 121.9 50.4Q121.9 52.1 122.7 53.2Q123.6 54.3 125.1 54.8Q126.6 55.4 128.3 55.4Z' +
  'M174.2 64Q168.8 64 165.3 62.7Q161.8 61.3 160.1 58.1Q158.4 55 158.4 49.4V30.7H151.9V20.3H158.4V8.6H170V20.3H179.5V30.7H170V47.8Q170 50.5 171 52.1Q171.9 53.6 175.5 53.6H179.1V64Z' +
  'M181.7 64V20.3H193.4V64ZM187.6 16Q184.3 16 182.3 14Q180.4 12.1 180.4 9Q180.4 5.8 182.4 3.8Q184.5 1.8 187.6 1.8Q190.6 1.8 192.7 3.7Q194.8 5.7 194.8 8.9Q194.8 12.1 192.8 14Q190.7 16 187.6 16Z'

/** O nome: o Q é o logo, e a cauda dele é o rabo com anéis, que passa por baixo de "uati". */
export function Marca(props: SVGProps<SVGSVGElement>) {
  return (
    <svg role="img" aria-label="Quati" viewBox="0 0 222 96" width={156} {...props}>
      <circle cx="31" cy="35" r="22" fill="none" stroke="currentColor" strokeWidth="14" />
      <path d={UATI} fill="currentColor" />
      {RABO.map((d, i) => (
        // O risco na cor do fundo separa os anéis entre si e do Q.
        <path key={d} d={d} fill={(RABO.length - 1 - i) % 2 ? 'var(--color-anel)' : 'currentColor'} stroke="var(--color-palha)" strokeWidth="2.6" paintOrder="stroke" />
      ))}
    </svg>
  )
}
