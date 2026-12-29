import { AnimatePresence, motion } from "framer-motion";
import { useTryOn } from "../context/TryOnContext";
import { TryOnStudioCore } from "./TryOnStudioCore";

export const TryOnDrawer = () => {
  const { isOpen, closeTryOn } = useTryOn();

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Mobile backdrop (desktop stays non-blocking so users can browse & click Try On on other garments live) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeTryOn}
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm md:hidden"
          />

          <motion.aside
            initial={{ x: "105%", opacity: 0.7 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "105%", opacity: 0.7 }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="fixed inset-x-2 bottom-2 top-2 z-50 md:inset-x-auto md:bottom-4 md:right-4 md:top-[76px] md:w-[365px] lg:w-[410px]"
            data-testid="tryon-drawer"
          >
            <TryOnStudioCore onClose={closeTryOn} />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
