import Link from "next/link";
import type { CartItem } from "@/lib/styleCart";
import { getShelfZone } from "@/lib/shelfZone";
import { scoreTier } from "@/lib/compatibility";
import CopyShelfLink from "@/components/CopyShelfLink";
import "@/app/shelf/[id]/shelf-share.css";

// The look of the public shelf page. Pure display: the page loads the items.

const ROW_SIZE = 3;

function chunk<T>(list: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += size) rows.push(list.slice(i, i + size));
  return rows;
}

function categoryLabel(item: CartItem): string {
  const l = item.secondary_category_labels?.[0];
  if (!l) return "Hair care";
  return l.charAt(0).toUpperCase() + l.slice(1).replace(/-/g, " ");
}

function Product({ item, index }: { item: CartItem; index: number }) {
  const score = item.compat_score;
  const tier = score != null ? scoreTier(score) : null;
  return (
    <li className="sh-item" style={{ ["--i" as string]: index }}>
      <div className="sh-photo">
        <div className="sh-pic">
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image_url} alt={item.product_name} loading="lazy" />
          ) : (
            <span className="sh-bottle" aria-hidden="true" />
          )}
          {score != null && tier && (
            <span
              className={`sh-score sh-score--${tier}${score >= 90 ? " sh-score--top" : ""}`}
              title="Qoyl match score for this person's hair"
            >
              {Math.round(score)}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

function Label({ item }: { item: CartItem }) {
  return (
    <li className="sh-label">
      <span className="sh-label-cat">{categoryLabel(item)}</span>
      <span className="sh-label-name">{item.product_name}</span>
    </li>
  );
}

function Shelf({
  title,
  icon,
  items,
  startIndex,
}: {
  title: string;
  icon: "drop" | "mirror";
  items: CartItem[];
  startIndex: number;
}) {
  const rows = chunk(items, ROW_SIZE);
  let counter = startIndex;
  return (
    <section className="sh-zone" aria-label={title}>
      <h2 className="sh-sign">
        {icon === "drop" ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3c3.2 4 6 7 6 10.2A6 6 0 0 1 6 13.2C6 10 8.8 7 12 3Z" fill="#B7D6DE" stroke="#6E9AA6" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <ellipse cx="12" cy="10" rx="6.5" ry="7.5" fill="#F4DCD6" stroke="#C98F83" strokeWidth="1.6" />
            <path d="M9 20h6" stroke="#C98F83" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        )}
        {title}
      </h2>
      {rows.map((row, r) => {
        const start = counter;
        counter += row.length;
        return (
          <div className="sh-row" key={r}>
            <ul className="sh-items">
              {row.map((item, k) => (
                <Product key={`${item.product_id ?? item.product_name}-${k}`} item={item} index={start + k} />
              ))}
            </ul>
            <div className="sh-board" aria-hidden="true">
              <span className="sh-peg sh-peg--l" />
              <span className="sh-peg sh-peg--r" />
            </div>
            <ul className="sh-labels">
              {row.map((item, k) => (
                <Label key={`${item.product_id ?? item.product_name}-${k}`} item={item} />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

export default function ShelfShareView({ items }: { items: CartItem[] }) {
  const shower = items.filter((i) => getShelfZone(i) === "shower");
  const vanity = items.filter((i) => getShelfZone(i) === "vanity");
  const total = shower.length + vanity.length;

  return (
    <main className="sh-wall">
      <div className="sh-bubbles" aria-hidden="true">
        <span /><span /><span /><span /><span />
      </div>

      <div className="sh-wrap">
        <header className="sh-head">
          <p className="sh-chip">a qoyl shelf</p>
          <h1 className="sh-title">Shelfie</h1>
          <svg className="sh-squiggle" viewBox="0 0 160 14" fill="none" aria-hidden="true">
            <path d="M3 8c10-8 17 6 27 0s17-8 27 0 17 6 27 0 17-8 27 0 17 6 24 0" stroke="#C8A86A" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
          <p className="sh-sub">
            {total > 0
              ? `Everything on my shelf, each one scored for my hair.`
              : "This shelf is still getting stocked."}
          </p>
        </header>

        {shower.length > 0 && <Shelf title="In the shower" icon="drop" items={shower} startIndex={0} />}
        {vanity.length > 0 && <Shelf title="On the vanity" icon="mirror" items={vanity} startIndex={shower.length} />}

        {total > 0 && (
          <p className="sh-legend">
            <span><i className="sh-dot sh-dot--green" />Good match</span>
            <span><i className="sh-dot sh-dot--amber" />Check ingredients</span>
            <span><i className="sh-dot sh-dot--red" />Not recommended</span>
          </p>
        )}

        <section className="sh-cta">
          <h2>Want a shelf like this?</h2>
          <p>Qoyl scores every product against your curl pattern, your climate and your routine, then fills your shelf for you.</p>
          <div className="sh-cta-buttons">
            <Link href="/auth" className="sh-btn sh-btn--primary">Build my shelf</Link>
            <CopyShelfLink className="sh-btn sh-btn--ghost" />
          </div>
        </section>
      </div>
    </main>
  );
}
