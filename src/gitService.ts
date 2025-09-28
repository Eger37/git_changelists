import * as vscode from 'vscode';
import { GitFileStatus } from './types';

export class GitService {
    private gitExtension: vscode.Extension<any> | undefined;
    private git: any;

    constructor() {
        this.initialize();
    }

    private async initialize(): Promise<void> {
        this.gitExtension = vscode.extensions.getExtension('vscode.git');
        if (this.gitExtension) {
            if (!this.gitExtension.isActive) {
                await this.gitExtension.activate();
            }
            this.git = this.gitExtension.exports.getAPI(1);
        }
    }

    public async getRepository(): Promise<any> {
        if (!this.git) {
            await this.initialize();
        }

        if (!this.git || this.git.repositories.length === 0) {
            return null;
        }

        return this.git.repositories[0];
    }

    public async getChangedFiles(): Promise<GitFileStatus[]> {
        const repository = await this.getRepository();
        if (!repository) {
            return [];
        }

        const workingTreeChanges = repository.state.workingTreeChanges || [];
        const indexChanges = repository.state.indexChanges || [];

        const allChanges = [...workingTreeChanges, ...indexChanges];

        return allChanges.map((change: any) => ({
            uri: change.uri,
            status: change.status.toString(),
            original: change.original
        }));
    }

    public async getWorkingTreeChanges(): Promise<GitFileStatus[]> {
        const repository = await this.getRepository();
        if (!repository) {
            return [];
        }

        const workingTreeChanges = repository.state.workingTreeChanges || [];

        return workingTreeChanges.map((change: any) => ({
            uri: change.uri,
            status: change.status.toString(),
            original: change.original
        }));
    }

    public async getStagedChanges(): Promise<GitFileStatus[]> {
        const repository = await this.getRepository();
        if (!repository) {
            return [];
        }

        const indexChanges = repository.state.indexChanges || [];

        return indexChanges.map((change: any) => ({
            uri: change.uri,
            status: change.status.toString(),
            original: change.original
        }));
    }

    public async stageFiles(files: string[]): Promise<void> {
        const repository = await this.getRepository();
        if (!repository) {
            return;
        }

        const uris = files.map(file => vscode.Uri.file(file));
        await repository.add(uris);
    }

    public async unstageFiles(files: string[]): Promise<void> {
        const repository = await this.getRepository();
        if (!repository) {
            return;
        }

        const uris = files.map(file => vscode.Uri.file(file));
        await repository.revert(uris);
    }

    public async commitFiles(message: string, files?: string[]): Promise<void> {
        const repository = await this.getRepository();
        if (!repository) {
            return;
        }

        if (files && files.length > 0) {
            // Stage only specific files, commit, then unstage others
            const allStagedFiles = await this.getStagedChanges();
            const currentlyStaged = allStagedFiles.map(f => f.uri.fsPath);

            // Unstage all currently staged files
            if (currentlyStaged.length > 0) {
                await this.unstageFiles(currentlyStaged);
            }

            // Stage only the files we want to commit
            await this.stageFiles(files);

            // Commit
            await repository.commit(message);

            // Restore previously staged files
            if (currentlyStaged.length > 0) {
                const filesToRestage = currentlyStaged.filter(f => !files.includes(f));
                if (filesToRestage.length > 0) {
                    await this.stageFiles(filesToRestage);
                }
            }
        } else {
            // Normal commit with currently staged files
            await repository.commit(message);
        }
    }

    public async isGitRepository(): Promise<boolean> {
        const repository = await this.getRepository();
        return repository !== null;
    }

    public async getGitStatus(): Promise<string> {
        const repository = await this.getRepository();
        if (!repository) {
            return 'No Git repository';
        }

        const workingTreeChanges = repository.state.workingTreeChanges?.length || 0;
        const indexChanges = repository.state.indexChanges?.length || 0;

        return `${workingTreeChanges} changed, ${indexChanges} staged`;
    }

    public onDidChangeRepository(callback: () => void): vscode.Disposable {
        if (!this.git) {
            return new vscode.Disposable(() => {});
        }

        return this.git.onDidChangeRepository(callback);
    }

    public async refresh(): Promise<void> {
        const repository = await this.getRepository();
        if (repository && repository.status) {
            await repository.status();
        }
    }
}