# Etiquetas de la balanza (Creta) — cómo relevar el formato y configurarlo

> **Estado:** PREPARADO. El parser es genérico y 100 % configurable, pero **el formato de la balanza Creta
> del local no se conoce todavía**. El preset "Creta" está vacío. Los presets de ejemplo **no están
> verificados** con ninguna balanza real.

## Cómo funciona

Las balanzas imprimen etiquetas con un código **EAN-13** que empieza con un prefijo reservado (habitualmente
`20`–`29`) y lleva adentro el **PLU** (número del producto en la balanza) y el **peso** o el **importe**:

```
2 0 0 0 0 0 1 0 1 2 3 4 5
└┬┘ └───┬───┘ └───┬───┘ └ dígito verificador
prefijo  PLU      peso (gramos) / importe
```

El parser (`src/balanza/parser.js`) lee la configuración:

| Campo            | Significado                                                                   |
| ---------------- | ----------------------------------------------------------------------------- |
| `longitud`       | Largo total del código (13 en EAN-13).                                        |
| `prefijos`       | Inicios válidos (todos del mismo largo), por ejemplo `20, 21, … 29`.          |
| `plu`            | Posición (empieza en 0 internamente; en pantalla, dígito N° desde 1) y largo. |
| `valor`          | Posición y largo del peso o importe.                                          |
| `tipo_valor`     | `peso` o `importe`.                                                           |
| `decimales`      | Decimales del valor: peso en gramos = 3; importe en pesos enteros = 0.        |
| `validar_digito` | Verifica el último dígito (EAN-13).                                           |

En la caja: si el código coincide con el formato (largo y prefijo) se interpreta como etiqueta; si no, se busca
como código de barras común. Con **peso**, el importe se calcula con el precio del sistema; con **importe**, se
cobra ese importe y el peso se calcula con el precio del sistema (para descontar stock). En ambos casos se
muestra una advertencia, porque **el precio cargado en la balanza puede no coincidir con el del sistema**.

## Relevar el formato con una etiqueta real

1. En la balanza, elegir un producto con PLU conocido (por ejemplo PLU **1**) y precio conocido.
2. Pesar algo de peso conocido (por ejemplo **1,234 kg**) e imprimir la etiqueta. Anotar el peso y el importe
   que figuran impresos.
3. En el sistema: Configuración › Balanza › **Probar etiqueta**, escanear la etiqueta y anotar los 13 dígitos.
4. Identificar las partes:
   - **Prefijo:** los primeros 1–2 dígitos (suelen ser `2X`).
   - **PLU:** buscar el número del producto (`00001`, `0001`…). Probar con otro PLU (por ejemplo 23) para ver
     qué dígitos cambian.
   - **Peso o importe:** buscar `01234` (peso en gramos) o el importe impreso. Si aparece el importe, la
     balanza trabaja "por importe".
   - **Último dígito:** verificador. Si hay un dígito suelto entre PLU y valor puede ser un verificador
     interno del precio: dejarlo afuera de PLU y valor.
5. Repetir con al menos: otro PLU, un peso mayor a 10 kg y (si la balanza imprime importe) un importe mayor
   a $ 99.999, para confirmar que los dígitos alcanzan.

## Configurarlo

1. Configuración › Balanza: elegir **Personalizado** (o el ejemplo más parecido) y completar largo, prefijos,
   posiciones del PLU y del valor, tipo, decimales y validación del dígito.
2. Escanear las etiquetas relevadas en **Probar etiqueta**: tiene que mostrar el PLU, el producto, el peso y el
   importe correctos, sin errores.
3. **Guardar formato** y marcar "Leer etiquetas de balanza en la caja".
4. En Productos, cargar en cada producto el **PLU** igual al de la balanza.
5. Anotar el formato final en [PENDIENTES_MANUALES.md](PENDIENTES_MANUALES.md) y, si se quiere, completarlo
   como preset "Creta" en `src/balanza/presets.js` (marcándolo `verificado: true`).

## Recomendaciones

- Mantener los **precios de la balanza iguales** a los del sistema (al actualizar precios, actualizar también la
  balanza) para que lo impreso coincida con lo cobrado.
- Si el lector no lee bien las etiquetas: limpiar el cabezal de la impresora de la balanza y verificar que el
  lector tenga habilitado EAN-13.

## Pruebas

`tests/unit/balanza.test.js` cubre etiquetas sintéticas de peso e importe, decimales, dígito verificador
inválido, prefijo no reconocido, largos incorrectos, valores en cero, PLU inexistente, validación de formatos,
presets y la integración con la caja y con "Probar etiqueta".
