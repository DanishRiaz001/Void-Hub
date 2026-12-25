import Link from "next/link";

export default function NotFound() {
  return (
    <section className="band">
      <div className="in sec">
        <h1>We could not find that page</h1>
        <p className="lead">It may have moved. The catalogue lists every style we make.</p>
        <div className="btns"><Link className="btn b1" href="/catalogue">Open the catalogue</Link><Link className="btn b2" href="/">Go to the home page</Link></div>
      </div>
    </section>
  );
}
