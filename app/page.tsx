import SiteFooter from '@/components/SiteFooter';
import Image from 'next/image';
import { cookies } from 'next/headers';
import GuestNavBar from '@/components/GuestNavBar';
import FestivalEasterEgg from '@/components/FestivalEasterEgg';
import FestivalComicIntro from '@/components/FestivalComicIntro';
import { festivalComicVisitKey } from '@/lib/festivalComicVisit';
import { getFestivalVideo, getHomepageLinks } from '@/lib/homepageLinks';

export const dynamic = 'force-dynamic';

export default function Home() {
  const { videoUrl, articles } = getHomepageLinks();
  const video = getFestivalVideo(videoUrl);

  return (
    <div className="festival-backdrop min-h-screen text-gray-800">
      {cookies().get(festivalComicVisitKey)?.value !== '1' && <FestivalComicIntro />}
      <GuestNavBar />
      <main className="mx-auto max-w-2xl px-4 pb-24 pt-4 sm:pb-8 sm:pt-24">
        <article className="festival-panel space-y-5 rounded-2xl p-4 sm:space-y-6 sm:p-6">
          <Image src="/theme/poster.webp" alt="无间道学生节主海报" width={1440} height={2160}
            priority unoptimized className="mx-auto h-auto w-full max-w-sm rounded-xl shadow-lg" />

          <header className="text-center">
            <h1>
              <Image src="/theme/wordmark.webp" alt="无间道" width={1024} height={238}
                unoptimized className="mx-auto h-auto w-full max-w-[16rem] rounded-lg" />
            </h1>
            <p className="mt-3 text-lg text-gray-700">清华大学电子系学生节</p>
          </header>

          <p className="border-t border-black/20 pt-4 leading-7 text-gray-700">
            欢迎来到电子系学生节「无间道」线上互动站！在这里，你可以查看节目单、发送弹幕实时互动，参与现场抽奖。信号不断，好戏无间，敬请欣赏！
          </p>

          <section className="border-t border-black/20 pt-4" aria-labelledby="festival-trailer">
            <h2 id="festival-trailer" className="mb-3 text-lg font-bold">学生节宣传片</h2>
            {video ? (
              <video
                className="aspect-video w-full rounded-lg bg-black object-contain"
                aria-labelledby="festival-trailer"
                controls
                playsInline
                preload="none"
                poster="/theme/center-screen.webp"
                src={video.url}
              />
            ) : (
              <div className="relative grid aspect-video place-items-center overflow-hidden rounded-lg bg-[#211923]">
                <Image src="/theme/center-screen.webp" alt="" fill sizes="(max-width: 640px) 100vw, 640px"
                  className="object-cover opacity-45" />
                <span className="relative rounded-full bg-[#211923]/85 px-4 py-2 text-sm font-medium text-[#f1e6dc]">
                  宣传片视频筹备中
                </span>
              </div>
            )}
          </section>

          {articles.length > 0 && (
            <section className="border-t border-black/20 pt-4" aria-labelledby="festival-news">
              <h2 id="festival-news" className="text-lg font-bold">学生节推送</h2>
              <ul className="mt-1 divide-y divide-black/10">
                {articles.map(({ title, url }, index) => (
                  <li key={index}>
                    <a href={url} target="_blank" rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 py-2.5 font-medium text-[#743a43] hover:underline">
                      <span className="min-w-0 break-words">{title}</span><span aria-hidden="true">↗</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>

        <SiteFooter className="mt-4 text-[#f1e4d8] drop-shadow-md" />
      </main>
      <FestivalEasterEgg />
    </div>
  );
}
