export const GITHUB_USERNAME = "govijr";

export type ContributionDay = {
  date: string;
  count: number;
  level: number;
};

export type GitHubStreak = {
  current: number;
  longest: number;
  totalYear: number;
  recent: ContributionDay[];
};

const RECENT_DAY_COUNT = 52;

const LEVEL: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

type GraphQLDay = {
  date: string;
  contributionCount: number;
  contributionLevel: string;
};

type GraphQLResponse = {
  data?: {
    user?: {
      contributionsCollection?: {
        contributionCalendar?: {
          totalContributions: number;
          weeks: { contributionDays: GraphQLDay[] }[];
        };
      };
    };
  };
  errors?: { message: string }[];
};

function currentStreak(days: ContributionDay[]): number {
  const newestFirst = [...days].reverse();
  let start = 0;

  // GitHub still counts the streak if today has not been contributed to yet.
  if (newestFirst[0]?.count === 0) {
    start = 1;
  }

  let streak = 0;
  for (const day of newestFirst.slice(start)) {
    if (day.count <= 0) break;
    streak += 1;
  }
  return streak;
}

function longestStreak(days: ContributionDay[]): number {
  let best = 0;
  let run = 0;
  for (const day of days) {
    if (day.count > 0) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}

export async function getGitHubStreak(): Promise<GitHubStreak | null> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return null;

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "govi-portfolio",
    },
    body: JSON.stringify({
      query: `
        query ($login: String!) {
          user(login: $login) {
            contributionsCollection {
              contributionCalendar {
                totalContributions
                weeks {
                  contributionDays {
                    date
                    contributionCount
                    contributionLevel
                  }
                }
              }
            }
          }
        }
      `,
      variables: { login: GITHUB_USERNAME },
    }),
    cache: "force-cache",
    next: { revalidate: 3600 },
  });

  if (!response.ok) return null;

  const body = (await response.json()) as GraphQLResponse;
  const calendar =
    body.data?.user?.contributionsCollection?.contributionCalendar;
  if (!calendar || body.errors?.length) return null;

  const days: ContributionDay[] = calendar.weeks.flatMap((week) =>
    week.contributionDays.map((day) => ({
      date: day.date,
      count: day.contributionCount,
      level: LEVEL[day.contributionLevel] ?? 0,
    })),
  );

  if (days.length === 0) return null;

  return {
    current: currentStreak(days),
    longest: longestStreak(days),
    totalYear: calendar.totalContributions,
    recent: days.slice(-RECENT_DAY_COUNT),
  };
}
