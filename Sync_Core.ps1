# ========================================================
# Mousumi Computer - Central Core Auto Sync Script
# ========================================================
$ErrorActionPreference = "Stop"
$corePath = "C:\Users\Mousumi Computer\Music\smart-portal-core.github.io-main"
$repoUrl  = "https://github.com/smart-portal-core/smart-portal-core.github.io.git"

Write-Host "`n========================================================" -ForegroundColor Cyan
Write-Host "   সেন্ট্রাল কোর (smart-portal-core) সিঙ্ক শুরু হচ্ছে...   " -ForegroundColor Cyan
Write-Host "========================================================`n" -ForegroundColor Cyan

if (!(Test-Path $corePath)) {
    Write-Host "ত্রুটি: সেন্ট্রাল কোর ফোল্ডারটি পাওয়া যায়নি: $corePath" -ForegroundColor Red
    pause
    exit
}

Set-Location $corePath

# গিট সংযোগ না থাকলে স্বয়ংক্রিয়ভাবে তৈরি করা
if (!(Test-Path (Join-Path $corePath ".git"))) {
    Write-Host "[১/৪] গিট ইনিশিয়ালাইজ করা হচ্ছে..." -ForegroundColor Yellow
    git init -b main
    git remote add origin $repoUrl
} else {
    $currentRemote = git remote get-url origin 2>$null
    if ($currentRemote -ne $repoUrl) {
        git remote remove origin 2>$null
        git remote add origin $repoUrl
    }
}

Write-Host "[২/৪] ফাইল পরিবর্তন স্ক্যান করা হচ্ছে..." -ForegroundColor Yellow
git add -A

$status = git status --porcelain
if ([string]::IsNullOrWhiteSpace($status)) {
    Write-Host "`n[চমৎকার!] কোনো পরিবর্তন পাওয়া যায়নি। সব ফাইল ইতিমধ্যেই আপ-টু-ডেট আছে।" -ForegroundColor Green
} else {
    Write-Host "[৩/৪] পরিবর্তিত ফাইলগুলো প্রস্তুত করা হচ্ছে..." -ForegroundColor Yellow
    $commitMsg = "Auto Sync: " + (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
    git commit -m $commitMsg

    Write-Host "[৪/৪] গিটহাবে আপলোড (Push) করা হচ্ছে..." -ForegroundColor Yellow
    Write-Host "(প্রথমবার ব্রাউজারে অথোরাইজেশন পপ-আপ আসলে 'Authorize' চাপুন)`n" -ForegroundColor Magenta
    
    git push -u origin main
    Write-Host "`n[সফল!] কেন্দ্রীয় ভান্ডারে সব ফাইল সফলভাবে আপলোড সম্পন্ন হয়েছে!" -ForegroundColor Green
}

Write-Host "`nসিঙ্ক প্রক্রিয়া সমাপ্ত।`n" -ForegroundColor Cyan