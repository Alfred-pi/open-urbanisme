import { motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { LanguageSwitcher } from './LanguageSwitcher';

interface NavbarProps {
  isHubActive?: boolean;
}

export function Navbar({ isHubActive = false }: NavbarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { t } = useLanguage();

  const navLinks = [
    { label: t.nav.about, href: '#about', isHub: false },
    { label: t.nav.approach, href: '#approach', isHub: false },
    { label: t.nav.deploy, href: '#deploy', isHub: false },
    { label: t.nav.research, href: '#research', isHub: false },
    { label: t.nav.hub, href: '#/hub', isHub: true },
  ];

  return (
    <motion.nav
      className="fixed top-0 left-0 right-0 z-50 bg-black/85 backdrop-blur-md border-b border-[var(--color-border)]"
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.4 }}
    >
      <div className="max-w-6xl mx-auto px-6 md:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <a href="#/" className="flex items-center gap-3">
            <img src={import.meta.env.BASE_URL + 'logo.png'} alt="Open Urbanism" className="h-8" />
          </a>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-6">
            {navLinks.map((link) => {
              const active = link.isHub && isHubActive;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`text-sm transition-colors ${
                    active
                      ? 'text-white font-semibold'
                      : 'text-[var(--color-text-2)] hover:text-white'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </div>

          {/* Right side */}
          <div className="hidden md:flex items-center gap-4">
            <LanguageSwitcher />
            <a
              href="#deploy"
              className="px-5 py-2 bg-white text-black text-sm font-semibold rounded-[8px] hover:bg-[var(--color-text-2)] transition-colors"
            >
              {t.nav.getStarted}
            </a>
          </div>

          {/* Mobile Menu Button */}
          <button
            className="md:hidden p-2"
            onClick={() => setIsOpen(!isOpen)}
            aria-label="Menu"
          >
            {isOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {isOpen && (
        <motion.div
          className="md:hidden bg-black border-t border-[var(--color-border)]"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
        >
          <div className="px-6 py-4 flex flex-col gap-3">
            {navLinks.map((link) => {
              const active = link.isHub && isHubActive;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`py-2 ${
                    active ? 'text-white font-semibold' : 'text-[var(--color-text-2)] hover:text-white'
                  }`}
                  onClick={() => setIsOpen(false)}
                >
                  {link.label}
                </a>
              );
            })}
            <div className="pt-4 border-t border-[var(--color-border)]">
              <LanguageSwitcher />
            </div>
          </div>
        </motion.div>
      )}
    </motion.nav>
  );
}
