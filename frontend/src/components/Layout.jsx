import { Header } from "./Header";
import { Footer } from "./Footer";
import { CartDrawer } from "./CartDrawer";
import { TryOnDrawer } from "./TryOnDrawer";
import { useTryOn } from "../context/TryOnContext";

export const Layout = ({ children }) => {
  const { isOpen } = useTryOn();
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className={`flex-1 transition-[padding] duration-300 ${isOpen ? "md:pr-[382px] lg:pr-[430px]" : ""}`}>
        {children}
      </main>
      <div className={`transition-[padding] duration-300 ${isOpen ? "md:pr-[382px] lg:pr-[430px]" : ""}`}>
        <Footer />
      </div>
      <CartDrawer />
      <TryOnDrawer />
    </div>
  );
};
